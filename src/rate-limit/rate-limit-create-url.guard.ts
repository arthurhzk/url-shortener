import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { RateLimitService } from './rate-limit.service';

function clientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded)) {
    return forwarded[0].split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

@Injectable()
export class RateLimitCreateUrlGuard implements CanActivate {
  constructor(private readonly rateLimit: RateLimitService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<{ setHeader: (k: string, v: string) => void }>();
    const ip = clientIp(req);

    const result = await this.rateLimit.consumeCreateUrlSlot(ip);
    if (result.allowed) {
      return true;
    }

    if (result.retryAfterSec !== undefined) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
    }
    throw new HttpException(
      'Too many URL create requests from this IP',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
