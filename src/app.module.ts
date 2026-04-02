import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from './config/configuration';
import { CacheModule } from './cache/cache.module';
import { CassandraModule } from './cassandra/cassandra.module';
import { HealthModule } from './health/health.module';
import { RedirectModule } from './redirect/redirect.module';
import { UrlsModule } from './urls/urls.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    CassandraModule,
    CacheModule,
    HealthModule,
    UrlsModule,
    RedirectModule,
  ],
})
export class AppModule {}
