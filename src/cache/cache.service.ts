import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

export interface CachedUrlPayload {
  originalUrl: string;
  expiresAt: string | null;
}

@Injectable()
export class CacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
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
      this.logger.error(`Redis error: ${err.message}`);
    });

    this.logger.log(`Redis connected at ${host}:${port}`);
  }

  async onModuleDestroy() {
    await this.client.quit();
  }

  private urlKey(code: string): string {
    return `url:${code}`;
  }

  private missKey(code: string): string {
    return `url:miss:${code}`;
  }

  async getCachedUrl(code: string): Promise<CachedUrlPayload | null> {
    const raw = await this.client.get(this.urlKey(code));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as CachedUrlPayload;
    } catch {
      return null;
    }
  }

  async setCachedUrl(
    code: string,
    payload: CachedUrlPayload,
    ttlSeconds?: number,
  ): Promise<void> {
    const ttl =
      ttlSeconds ?? this.config.get<number>('redis.ttlSeconds') ?? 3600;
    await this.client.set(
      this.urlKey(code),
      JSON.stringify(payload),
      'EX',
      ttl,
    );
    await this.client.del(this.missKey(code));
  }

  async setNegativeMiss(code: string): Promise<void> {
    const ttl =
      this.config.get<number>('redis.negativeTtlSeconds') ?? 300;
    await this.client.set(this.missKey(code), '1', 'EX', ttl);
  }

  async isNegativeMiss(code: string): Promise<boolean> {
    const v = await this.client.get(this.missKey(code));
    return v === '1';
  }

  async invalidate(code: string): Promise<void> {
    await this.client.del(this.urlKey(code), this.missKey(code));
  }
}
