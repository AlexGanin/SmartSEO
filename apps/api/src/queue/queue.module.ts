import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import {
  CRAWL_FINALIZATION_QUEUE,
  CRAWL_ORCHESTRATION_QUEUE,
  CRAWL_PAGES_QUEUE,
} from '@smart-seo/crawler';

import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { CrawlQueueService } from './queue.service.js';

function redisConnection(redisUrl: string) {
  const url = new URL(redisUrl);
  if (url.protocol !== 'redis:' && url.protocol !== 'rediss:') {
    throw new Error('REDIS_URL must use redis or rediss');
  }
  const database = url.pathname === '' || url.pathname === '/' ? 0 : Number(url.pathname.slice(1));
  if (!Number.isInteger(database) || database < 0) {
    throw new Error('REDIS_URL database is invalid');
  }
  return {
    host: url.hostname,
    port: url.port === '' ? 6379 : Number(url.port),
    db: database,
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 500,
    ...(url.username === '' ? {} : { username: decodeURIComponent(url.username) }),
    ...(url.password === '' ? {} : { password: decodeURIComponent(url.password) }),
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
  };
}

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        connection: redisConnection(config.redisUrl),
        prefix: 'smart-seo',
      }),
    }),
    BullModule.registerQueue(
      { name: CRAWL_ORCHESTRATION_QUEUE },
      { name: CRAWL_PAGES_QUEUE },
      { name: CRAWL_FINALIZATION_QUEUE },
    ),
  ],
  providers: [CrawlQueueService],
  exports: [CrawlQueueService],
})
export class CrawlQueueModule {}
