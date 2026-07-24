import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import {
  CRAWL_FINALIZATION_QUEUE,
  CRAWL_MAINTENANCE_QUEUE,
  CRAWL_ORCHESTRATION_QUEUE,
  CRAWL_PAGES_QUEUE,
} from '@smart-seo/crawler';

import { WORKER_CONFIG, type WorkerConfig } from '../config/worker-config.js';
import { WorkerQueueService } from './queue.service.js';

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
    maxRetriesPerRequest: null,
    connectTimeout: 1_000,
    ...(url.username === '' ? {} : { username: decodeURIComponent(url.username) }),
    ...(url.password === '' ? {} : { password: decodeURIComponent(url.password) }),
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
  };
}

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [WORKER_CONFIG],
      useFactory: (config: WorkerConfig) => ({
        connection: redisConnection(config.redisUrl),
        prefix: 'smart-seo',
      }),
    }),
    BullModule.registerQueue(
      { name: CRAWL_ORCHESTRATION_QUEUE },
      { name: CRAWL_PAGES_QUEUE },
      { name: CRAWL_FINALIZATION_QUEUE },
      { name: CRAWL_MAINTENANCE_QUEUE },
    ),
  ],
  providers: [WorkerQueueService],
  exports: [WorkerQueueService],
})
export class WorkerQueueModule {}
