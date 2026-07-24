import { randomUUID } from 'node:crypto';

import type { CrawlOrchestrationJob } from '@smart-seo/contracts';
import {
  CRAWL_FINALIZATION_QUEUE,
  CRAWL_MAINTENANCE_QUEUE,
  CRAWL_ORCHESTRATION_QUEUE,
  CRAWL_PAGES_QUEUE,
  crawlJobOptions,
} from '@smart-seo/crawler';
import { Queue, QueueEvents, Worker, type ConnectionOptions } from 'bullmq';

import { WorkerQueueService } from '../src/queue/queue.service.js';

const redisUrl = process.env['TEST_REDIS_URL'];
const integration = redisUrl === undefined ? describe.skip : describe;

function connection(input: string): ConnectionOptions {
  const url = new URL(input);
  if (url.protocol !== 'redis:' && url.protocol !== 'rediss:') {
    throw new Error('TEST_REDIS_URL must use redis or rediss');
  }
  const database = url.pathname === '' || url.pathname === '/' ? 0 : Number(url.pathname.slice(1));
  return {
    host: url.hostname,
    port: url.port === '' ? 6379 : Number(url.port),
    db: database,
    maxRetriesPerRequest: null,
    connectTimeout: 1_000,
    ...(url.username === '' ? {} : { username: decodeURIComponent(url.username) }),
    ...(url.password === '' ? {} : { password: decodeURIComponent(url.password) }),
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
  };
}

function payload(): CrawlOrchestrationJob {
  const crawlRunId = randomUUID();
  return {
    version: 1,
    crawlRunId,
    workspaceId: randomUUID(),
    siteId: randomUUID(),
    requestId: randomUUID(),
    idempotencyKey: `orchestration-${crawlRunId}`,
  };
}

integration('real Redis/BullMQ delivery', () => {
  let redis: ConnectionOptions;

  beforeAll(() => {
    if (redisUrl === undefined) {
      throw new Error('TEST_REDIS_URL is required');
    }
    redis = connection(redisUrl);
  });

  it('deduplicates producer delivery with the stable orchestration job ID', async () => {
    const prefix = `smart-seo-qa-${randomUUID()}`;
    const orchestration = new Queue<CrawlOrchestrationJob>(CRAWL_ORCHESTRATION_QUEUE, {
      connection: redis,
      prefix,
    });
    const pages = new Queue(CRAWL_PAGES_QUEUE, { connection: redis, prefix });
    const finalization = new Queue(CRAWL_FINALIZATION_QUEUE, {
      connection: redis,
      prefix,
    });
    const maintenance = new Queue(CRAWL_MAINTENANCE_QUEUE, {
      connection: redis,
      prefix,
    });
    try {
      const service = new WorkerQueueService(orchestration, pages, finalization, maintenance);
      const data = payload();

      await Promise.all([
        service.orchestration(data),
        service.orchestration(data),
        service.orchestration(data),
      ]);

      const jobs = await orchestration.getJobs([
        'waiting',
        'active',
        'delayed',
        'completed',
        'failed',
      ]);
      expect(jobs).toHaveLength(1);
      expect(jobs[0]?.id).toBe(`crawl-orchestration-${data.crawlRunId}`);
      expect(jobs[0]?.data).toEqual(data);
    } finally {
      await orchestration.obliterate({ force: true });
      await Promise.all([
        orchestration.close(),
        pages.close(),
        finalization.close(),
        maintenance.close(),
      ]);
    }
  });

  it('retries a transient worker failure and completes on the configured attempt', async () => {
    const prefix = `smart-seo-qa-${randomUUID()}`;
    const queue = new Queue<CrawlOrchestrationJob>(CRAWL_ORCHESTRATION_QUEUE, {
      connection: redis,
      prefix,
    });
    const events = new QueueEvents(CRAWL_ORCHESTRATION_QUEUE, {
      connection: redis,
      prefix,
    });
    let deliveries = 0;
    const worker = new Worker<CrawlOrchestrationJob>(
      CRAWL_ORCHESTRATION_QUEUE,
      async () => {
        deliveries += 1;
        if (deliveries === 1) {
          throw new Error('transient fixture failure');
        }
        return { completed: true };
      },
      { connection: redis, prefix },
    );
    try {
      await events.waitUntilReady();
      await worker.waitUntilReady();
      const data = payload();
      const job = await queue.add(
        'orchestrate-crawl',
        data,
        crawlJobOptions(`crawl-orchestration-${data.crawlRunId}`),
      );

      await expect(job.waitUntilFinished(events, 10_000)).resolves.toEqual({
        completed: true,
      });
      expect(deliveries).toBe(2);
    } finally {
      await worker.close();
      await events.close();
      await queue.obliterate({ force: true });
      await queue.close();
    }
  });

  it('delivers a persisted job after producer close and worker restart', async () => {
    const prefix = `smart-seo-qa-${randomUUID()}`;
    const producer = new Queue<CrawlOrchestrationJob>(CRAWL_ORCHESTRATION_QUEUE, {
      connection: redis,
      prefix,
    });
    const data = payload();
    await producer.add(
      'orchestrate-crawl',
      data,
      crawlJobOptions(`crawl-orchestration-${data.crawlRunId}`),
    );
    await producer.close();

    const queue = new Queue<CrawlOrchestrationJob>(CRAWL_ORCHESTRATION_QUEUE, {
      connection: redis,
      prefix,
    });
    const events = new QueueEvents(CRAWL_ORCHESTRATION_QUEUE, {
      connection: redis,
      prefix,
    });
    let deliveredId = '';
    const worker = new Worker<CrawlOrchestrationJob>(
      CRAWL_ORCHESTRATION_QUEUE,
      async (job) => {
        deliveredId = job.id ?? '';
        return { recovered: true };
      },
      { connection: redis, prefix },
    );
    try {
      await events.waitUntilReady();
      await worker.waitUntilReady();
      const persisted = await queue.getJob(`crawl-orchestration-${data.crawlRunId}`);
      expect(persisted).not.toBeUndefined();
      await expect(persisted?.waitUntilFinished(events, 10_000)).resolves.toEqual({
        recovered: true,
      });
      expect(deliveredId).toBe(`crawl-orchestration-${data.crawlRunId}`);
    } finally {
      await worker.close();
      await events.close();
      await queue.obliterate({ force: true });
      await queue.close();
    }
  });
});
