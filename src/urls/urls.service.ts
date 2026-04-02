import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { customAlphabet } from 'nanoid';
import { CacheService } from '../cache/cache.service';
import { CassandraService } from '../cassandra/cassandra.service';
import { CreateUrlDto } from './dto/create-url.dto';

const base62Alphabet =
  '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const generateShortCode = customAlphabet(base62Alphabet, 7);
const MAX_GENERATION_ATTEMPTS = 8;

@Injectable()
export class UrlsService {
  constructor(
    private readonly cassandra: CassandraService,
    private readonly cache: CacheService,
    private readonly config: ConfigService,
  ) {}

  private normalizeBaseUrl(): string {
    return this.config.get<string>('shortUrlBase')!.replace(/\/$/, '');
  }

  private assertValidPublicUrl(url: string) {
    try {
      const u = new URL(url);
      if (!['http:', 'https:'].includes(u.protocol)) {
        throw new Error('invalid protocol');
      }
    } catch {
      throw new BadRequestException('originalUrl must use http or https');
    }
  }

  async create(dto: CreateUrlDto) {
    this.assertValidPublicUrl(dto.originalUrl);

    const createdAt = new Date();
    const expiresAt =
      dto.expiresIn != null
        ? new Date(createdAt.getTime() + dto.expiresIn * 1000)
        : null;

    let shortCode: string;
    if (dto.customCode) {
      shortCode = dto.customCode;
      const applied = await this.cassandra.insertUrl(
        shortCode,
        dto.originalUrl,
        createdAt,
        expiresAt,
        dto.expiresIn,
      );
      if (!applied) {
        throw new ConflictException('customCode already exists');
      }
    } else {
      shortCode = await this.insertWithGeneratedCode(
        dto.originalUrl,
        createdAt,
        expiresAt,
        dto.expiresIn,
      );
    }

    const base = this.normalizeBaseUrl();
    return {
      shortCode,
      shortUrl: `${base}/${shortCode}`,
      originalUrl: dto.originalUrl,
      createdAt: createdAt.toISOString(),
      expiresAt: expiresAt?.toISOString() ?? null,
    };
  }

  private async insertWithGeneratedCode(
    originalUrl: string,
    createdAt: Date,
    expiresAt: Date | null,
    ttlSeconds: number | undefined,
  ): Promise<string> {
    for (let i = 0; i < MAX_GENERATION_ATTEMPTS; i++) {
      const code = generateShortCode();
      const applied = await this.cassandra.insertUrl(
        code,
        originalUrl,
        createdAt,
        expiresAt,
        ttlSeconds,
      );
      if (applied) {
        return code;
      }
    }
    throw new ServiceUnavailableException(
      'Could not allocate a unique short code',
    );
  }

  async getStats(shortCode: string) {
    const row = await this.cassandra.findUrlByShortCode(shortCode);
    if (!row) {
      throw new NotFoundException('Short URL not found');
    }
    const clickCount = await this.cassandra.getClickCount(shortCode);
    return {
      shortCode: row.shortCode,
      originalUrl: row.originalUrl,
      createdAt: row.createdAt.toISOString(),
      clickCount,
    };
  }

  async remove(shortCode: string) {
    const row = await this.cassandra.findUrlByShortCode(shortCode);
    if (!row) {
      throw new NotFoundException('Short URL not found');
    }
    await this.cassandra.deleteUrl(shortCode);
    await this.cache.invalidate(shortCode);
  }
}
