import { registerAs } from '@nestjs/config';

export default registerAs('redis', () => ({
  host: process.env.REDIS_HOST ?? 'localhost',
  port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
  password: process.env.REDIS_PASSWORD || undefined,
  ttlSeconds: parseInt(process.env.REDIS_CACHE_TTL_SECONDS ?? '3600', 10),
  negativeTtlSeconds: parseInt(
    process.env.REDIS_NEGATIVE_CACHE_TTL_SECONDS ?? '300',
    10,
  ),
}));
