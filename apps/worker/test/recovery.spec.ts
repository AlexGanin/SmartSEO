import { loadWorkerConfig } from '../src/config/worker-config.js';
import { CrawlRecoveryService } from '../src/crawl/recovery.service.js';
import { CrawlRepository } from '../src/crawl/crawl.repository.js';
import { WorkerQueueService } from '../src/queue/queue.service.js';
import { testMock } from './test-mock.js';

const run = {
  id: '11111111-1111-4111-8111-111111111111',
  workspaceId: '22222222-2222-4222-8222-222222222222',
  siteId: '33333333-3333-4333-8333-333333333333',
};
const entry = {
  id: '44444444-4444-4444-8444-444444444444',
  crawlRunId: run.id,
  workspaceId: run.workspaceId,
  siteId: run.siteId,
};

function resolvedMock<Result>(value: Result) {
  return testMock<unknown[], Promise<Result>>(async () => value);
}

describe('CrawlRecoveryService', () => {
  it('requeues durable PostgreSQL state with stable idempotency payloads', async () => {
    const repository = {
      recoverStale: resolvedMock(undefined),
      queuedRuns: resolvedMock([run]),
      discoveredFrontier: resolvedMock([entry]),
      markQueued: resolvedMock(undefined),
      queuedFrontier: resolvedMock([entry]),
      finalizableRuns: resolvedMock([run]),
    };
    const queue = {
      orchestration: resolvedMock(undefined),
      page: resolvedMock(undefined),
      finalization: resolvedMock(undefined),
    };
    const service = new CrawlRecoveryService(
      repository as unknown as CrawlRepository,
      queue as unknown as WorkerQueueService,
      loadWorkerConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://test:test@127.0.0.1:55432/test',
        REDIS_URL: 'redis://127.0.0.1:6379/15',
      }),
    );

    await service.recover();

    expect(repository.recoverStale.calls[0]).toEqual([expect.any(Date)]);
    expect(repository.markQueued.calls[0]).toEqual([
      entry.id,
      entry.crawlRunId,
      entry.workspaceId,
      entry.siteId,
    ]);
    expect(queue.orchestration.calls[0]).toEqual([
      expect.objectContaining({
        crawlRunId: run.id,
        workspaceId: run.workspaceId,
        siteId: run.siteId,
        version: 1,
        idempotencyKey: `orchestration-${run.id}`,
        requestId: expect.any(String),
      }),
    ]);
    expect(queue.page.calls[0]).toEqual([
      expect.objectContaining({
        version: 1,
        crawlRunId: run.id,
        workspaceId: run.workspaceId,
        siteId: run.siteId,
        frontierEntryId: entry.id,
        idempotencyKey: `page-${entry.id}`,
        requestId: expect.any(String),
      }),
    ]);
    expect(queue.finalization.calls[0]).toEqual([
      expect.objectContaining({
        crawlRunId: run.id,
        workspaceId: run.workspaceId,
        siteId: run.siteId,
        version: 1,
        idempotencyKey: `finalization-${run.id}`,
        requestId: expect.any(String),
      }),
    ]);
  });

  it('prevents overlapping recovery passes', async () => {
    let release = (): void => undefined;
    const stale = new Promise<void>((resolve) => {
      release = resolve;
    });
    const repository = {
      recoverStale: testMock<unknown[], Promise<void>>(() => stale),
      queuedRuns: resolvedMock([]),
      discoveredFrontier: resolvedMock([]),
      markQueued: resolvedMock(undefined),
      queuedFrontier: resolvedMock([]),
      finalizableRuns: resolvedMock([]),
    };
    const queue = {
      orchestration: resolvedMock(undefined),
      page: resolvedMock(undefined),
      finalization: resolvedMock(undefined),
    };
    const service = new CrawlRecoveryService(
      repository as unknown as CrawlRepository,
      queue as unknown as WorkerQueueService,
      loadWorkerConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://test:test@127.0.0.1:55432/test',
        REDIS_URL: 'redis://127.0.0.1:6379/15',
      }),
    );

    const first = service.recover();
    await Promise.resolve();
    await service.recover();
    expect(repository.recoverStale.calls).toHaveLength(1);
    release();
    await first;
  });
});
