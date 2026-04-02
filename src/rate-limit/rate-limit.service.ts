import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import Redis from 'ioredis';

/** Atomic sliding window: ZREMRANGEBYSCORE, ZCARD, ZADD, PEXPIRE. Returns {1,0} or {0, retryAfterMs}. */
const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local windowStart = tonumber(ARGV[1])
local now = tonumber(ARGV[2])
local maxRequests = tonumber(ARGV[3])
local member = ARGV[4]
local ttlMs = tonumber(ARGV[5])
local windowMs = tonumber(ARGV[6])

redis.call('ZREMRANGEBYSCORE', key, '-inf', windowStart - 1)
local count = redis.call('ZCARD', key)
if count >= maxRequests then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local oldestScore = tonumber(oldest[2])
  local retryAfterMs = math.max(0, oldestScore + windowMs - now)
  return { 0, retryAfterMs }
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, ttlMs)
return { 1, 0 }
`;

export interface RateLimitCheckResult {
  allowed: boolean;
  /** Seconds until retry is sensible (HTTP Retry-After). */
  retryAfterSec?: number;
}

@Injectable()
export class RateLimitService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RateLimitService.name);
  private client!: Redis;

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const host = this.config.get<string>('redis.host')!;
    const port = this.config.get<number>('redis.port')!;
    const password = this.config.get<string | undefined>('redis.password');

    this.client = new Redis({
      host,
      port,
      password,
      maxRetriesPerRequest: 3,
      lazyConnect: false,
    });

    this.client.on('error', (err) => {
      this.logger.error(`Redis (rate limit) error: ${err.message}`);
    });

    this.logger.log(`Rate limit Redis connected at ${host}:${port}`);
  }

  async onModuleDestroy() {
    await this.client.quit();
  }

  private createUrlKey(ip: string): string {
    const normalized = ip.trim();
    return `ratelimit:url:create:ip:${normalized}`;
  }

  /**
   * Records one request and enforces sliding-window max for URL create per IP.
   */
  async consumeCreateUrlSlot(
    ip: string,
  ): Promise<RateLimitCheckResult> {
    const failOpen = this.config.get<boolean>('rateLimit.failOpen') ?? true;
    const max = this.config.get<number>('rateLimit.createUrl.perIp.max')!;
    const windowMs = this.config.get<number>('rateLimit.createUrl.perIp.windowMs')!;

    const now = Date.now();
    const windowStart = now - windowMs;
    const key = this.createUrlKey(ip);
    const member = `${now}:${randomUUID()}`;
    const ttlMs = windowMs + Math.min(windowMs, 120_000);

    try {
      const raw = (await this.client.eval(
        SLIDING_WINDOW_LUA,
        1,
        key,
        String(windowStart),
        String(now),
        String(max),
        member,
        String(ttlMs),
        String(windowMs),
      )) as [number, number];

      const allowed = Number(raw[0]) === 1;
      if (allowed) {
        return { allowed: true };
      }
      const retryAfterMs = Number(raw[1]);
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      };
    } catch (err) {
      this.logger.warn(
        `Rate limit check failed, failOpen=${failOpen}: ${String(err)}`,
      );
      if (failOpen) {
        return { allowed: true };
      }
      throw err;
    }
  }
}
