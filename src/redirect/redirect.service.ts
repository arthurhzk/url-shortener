import {
  GoneException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheService } from '../cache/cache.service';
import { CassandraService } from '../cassandra/cassandra.service';

const RESERVED_CODES = new Set([
  'health',
  'urls',
  'favicon.ico',
  'robots.txt',
]);

@Injectable()
export class RedirectService {
  private readonly logger = new Logger(RedirectService.name);

  constructor(
    private readonly cassandra: CassandraService,
    private readonly cache: CacheService,
    private readonly config: ConfigService,
  ) {}

  private parseExpiresAt(expiresAt: string | null): Date | null {
    if (!expiresAt) return null;
    const d = new Date(expiresAt);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  private isExpired(expiresAt: Date | null): boolean {
    if (!expiresAt) return false;
    return expiresAt.getTime() <= Date.now();
  }

  /**
   * Returns the destination URL for a short code, or throws NotFoundException / GoneException.
   */
  async resolve(shortCode: string): Promise<string> {
    if (RESERVED_CODES.has(shortCode.toLowerCase())) {
      throw new NotFoundException('Short URL not found');
    }

    if (await this.cache.isNegativeMiss(shortCode)) {
      throw new NotFoundException('Short URL not found');
    }

    const cached = await this.cache.getCachedUrl(shortCode);
    if (cached) {
      const exp = this.parseExpiresAt(cached.expiresAt);
      if (this.isExpired(exp)) {
        await this.cache.invalidate(shortCode);
        throw new GoneException('This short URL has expired');
      }
      void this.trackClick(shortCode);
      return cached.originalUrl;
    }

    const row = await this.cassandra.findUrlByShortCode(shortCode);
    if (!row) {
      await this.cache.setNegativeMiss(shortCode);
      throw new NotFoundException('Short URL not found');
    }

    const exp = row.expiresAt;
    if (this.isExpired(exp)) {
      await this.cache.invalidate(shortCode);
      throw new GoneException('This short URL has expired');
    }

    await this.cache.setCachedUrl(shortCode, {
      originalUrl: row.originalUrl,
      expiresAt: exp ? exp.toISOString() : null,
    });

    void this.trackClick(shortCode);
    return row.originalUrl;
  }

  private trackClick(shortCode: string) {
    this.cassandra
      .incrementClickCount(shortCode)
      .catch((err) =>
        this.logger.warn(
          `click counter update failed for ${shortCode}: ${err?.message ?? err}`,
        ),
      );
  }

  getRedirectStatusCode(): number {
    const code = this.config.get<number>('redirectStatusCode') ?? 301;
    return code === 302 ? 302 : 301;
  }
}
