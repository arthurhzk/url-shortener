import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client, types } from 'cassandra-driver';

export interface UrlRecord {
  shortCode: string;
  originalUrl: string;
  createdAt: Date;
  expiresAt: Date | null;
}

@Injectable()
export class CassandraService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CassandraService.name);
  private client!: Client;
  private keyspace!: string;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit() {
    const contactPoints = this.config.get<string[]>('cassandra.contactPoints')!;
    const localDatacenter = this.config.get<string>(
      'cassandra.localDatacenter',
    )!;
    this.keyspace = this.config.get<string>('cassandra.keyspace')!;

    this.client = new Client({
      contactPoints,
      localDataCenter: localDatacenter,
      keyspace: this.keyspace,
      queryOptions: {
        consistency: types.consistencies.localQuorum,
      },
    });

    await this.client.connect();
    this.logger.log(`Connected to Cassandra (keyspace: ${this.keyspace})`);
  }

  async onModuleDestroy() {
    await this.client.shutdown();
  }

  private getRawClient(): Client {
    return this.client;
  }

  async findUrlByShortCode(shortCode: string): Promise<UrlRecord | null> {
    const query = `SELECT short_code, original_url, created_at, expires_at
                   FROM urls WHERE short_code = ?`;
    const result = await this.getRawClient().execute(query, [shortCode], {
      prepare: true,
      consistency: types.consistencies.localOne,
    });
    const row = result.first();
    if (!row) return null;
    return {
      shortCode: row.get('short_code'),
      originalUrl: row.get('original_url'),
      createdAt: row.get('created_at'),
      expiresAt: row.get('expires_at'),
    };
  }

  /** LWT insert; returns false if `short_code` already exists. */
  async insertUrl(
    shortCode: string,
    originalUrl: string,
    createdAt: Date,
    expiresAt: Date | null,
    ttlSeconds?: number,
  ): Promise<boolean> {
    const query = ttlSeconds
      ? `INSERT INTO urls (short_code, original_url, created_at, expires_at)
         VALUES (?, ?, ?, ?) IF NOT EXISTS USING TTL ?`
      : `INSERT INTO urls (short_code, original_url, created_at, expires_at)
         VALUES (?, ?, ?, ?) IF NOT EXISTS`;

    const params = ttlSeconds
      ? [shortCode, originalUrl, createdAt, expiresAt, ttlSeconds]
      : [shortCode, originalUrl, createdAt, expiresAt];

    const result = await this.getRawClient().execute(query, params, {
      prepare: true,
      consistency: types.consistencies.localQuorum,
      serialConsistency: types.consistencies.localSerial,
    });
    const row = result.first();
    return row?.get('[applied]') === true;
  }

  async deleteUrl(shortCode: string): Promise<void> {
    await this.getRawClient().execute(
      'DELETE FROM urls WHERE short_code = ?',
      [shortCode],
      { prepare: true },
    );
    await this.getRawClient().execute(
      'DELETE FROM url_clicks WHERE short_code = ?',
      [shortCode],
      { prepare: true },
    );
  }

  async incrementClickCount(shortCode: string): Promise<void> {
    await this.getRawClient().execute(
      'UPDATE url_clicks SET click_count = click_count + 1 WHERE short_code = ?',
      [shortCode],
      { prepare: true },
    );
  }

  async getClickCount(shortCode: string): Promise<number> {
    const result = await this.getRawClient().execute(
      'SELECT click_count FROM url_clicks WHERE short_code = ?',
      [shortCode],
      { prepare: true, consistency: types.consistencies.localOne },
    );
    const row = result.first();
    if (!row) return 0;
    const c = row.get('click_count');
    return c != null ? Number(c) : 0;
  }
}
