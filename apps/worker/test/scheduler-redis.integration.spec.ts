import { randomUUID } from 'node:crypto';

import type {
  CrawlFinalizationJob,
  CrawlOrchestrationJob,
  CrawlPageJob,
  CrawlScheduleTickJob,
} from '@smart-seo/contracts';
import {
  CRAWL_FINALIZATION_QUEUE,
  CRAWL_MAINTENANCE_QUEUE,
  CRAWL_ORCHESTRATION_QUEUE,
  CRAWL_PAGES_QUEUE,
  siteScheduleId,
} from '@smart-seo/crawler';
import { Queue, type ConnectionOptions } from 'bullmq';

import { WorkerQueueService } from '../src/queue/queue.service.js';

const redisUrl = process.env['TEST_REDIS_URL'];
const integration = redisUrl === undefined ? describe.skip : describe;

function connection(input: string): ConnectionOptions {
  const url = new URL(input);
  return {
    host: url.hostname,
    port: url.port === '' ? 6379 : Number(url.port),
    db: url.pathname === '' || url.pathname === '/' ? 0 : Number(url.pathname.slice(1)),
    maxRetriesPerRequest: null,
    connectTimeout: 1_000,
    ...(url.password === '' ? {} : { password: decodeURIComponent(url.password) }),
  };
}

integration('BullMQ Job Scheduler reconciliation', () => {
  it('replaces a schedule by stable id, survives queue reopen, and removes it', async () => {
    if (redisUrl === undefined) {
      throw new Error('TEST_REDIS_URL is required');
    }
    const redis = connection(redisUrl);
    const prefix = `smart-seo-scheduler-${randomUUID()}`;
    const orchestration = new Queue<CrawlOrchestrationJob>(CRAWL_ORCHESTRATION_QUEUE, {
      connection: redis,
      prefix,
    });
    const pages = new Queue<CrawlPageJob>(CRAWL_PAGES_QUEUE, { connection: redis, prefix });
    const finalization = new Queue<CrawlFinalizationJob>(CRAWL_FINALIZATION_QUEUE, {
      connection: redis,
      prefix,
    });
    let maintenance = new Queue<CrawlScheduleTickJob>(CRAWL_MAINTENANCE_QUEUE, {
      connection: redis,
      prefix,
    });
    const siteId = randomUUID();
    const payload: CrawlScheduleTickJob = {
      version: 1,
      workspaceId: randomUUID(),
      siteId,
      scheduleRevision: 1,
    };
    const schedulerId = siteScheduleId(siteId);
    try {
      let service = new WorkerQueueService(orchestration, pages, finalization, maintenance);
      await service.upsertSchedule(schedulerId, '0 * * * *', 'Europe/Moscow', payload);
      await service.upsertSchedule(schedulerId, '15 * * * *', 'Europe/Moscow', {
        ...payload,
        scheduleRevision: 2,
      });
      let schedulers = await maintenance.getJobSchedulers();
      expect(schedulers).toHaveLength(1);
      expect(schedulers[0]).toMatchObject({
        key: schedulerId,
        pattern: '15 * * * *',
        tz: 'Europe/Moscow',
      });

      await maintenance.close();
      maintenance = new Queue<CrawlScheduleTickJob>(CRAWL_MAINTENANCE_QUEUE, {
        connection: redis,
        prefix,
      });
      service = new WorkerQueueService(orchestration, pages, finalization, maintenance);
      schedulers = await service.getSchedules(0, 10);
      expect(schedulers).toHaveLength(1);

      await expect(service.removeSchedule(schedulerId)).resolves.toBe(true);
      await expect(maintenance.getJobSchedulers()).resolves.toHaveLength(0);
    } finally {
      await maintenance.obliterate({ force: true });
      await Promise.all([
        orchestration.close(),
        pages.close(),
        finalization.close(),
        maintenance.close(),
      ]);
    }
  });
});
