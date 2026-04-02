import { Module } from '@nestjs/common';
import { RateLimitCreateUrlGuard } from './rate-limit-create-url.guard';
import { RateLimitService } from './rate-limit.service';

@Module({
  providers: [RateLimitService, RateLimitCreateUrlGuard],
  exports: [RateLimitService, RateLimitCreateUrlGuard],
})
export class RateLimitModule {}
