import type { CrawlPageJob } from '@smart-seo/contracts';
import { CrawlerError } from '@smart-seo/crawler';
import type { Job } from 'bullmq';

import { CrawlRepository } from '../src/crawl/crawl.repository.js';
import { CrawlerRuntimeService } from '../src/crawl/crawler-runtime.service.js';
import { PageProcessor } from '../src/crawl/page.processor.js';
import { HostRateLimiter } from '../src/crawl/host-rate-limiter.js';
import { WorkerQueueService } from '../src/queue/queue.service.js';
import { testMock } from './test-mock.js';

const ids = {
  crawlRunId: '11111111-1111-4111-8111-111111111111',
  workspaceId: '22222222-2222-4222-8222-222222222222',
  siteId: '33333333-3333-4333-8333-333333333333',
  requestId: '44444444-4444-4444-8444-444444444444',
  frontierEntryId: '55555555-5555-4555-8555-555555555555',
} as const;

const payload: CrawlPageJob = {
  version: 1,
  ...ids,
  idempotencyKey: `page-${ids.frontierEntryId}`,
};

function resolvedMock<Result>(value: Result) {
  return testMock<unknown[], Promise<Result>>(async () => value);
}

function job(overrides: Partial<Job<CrawlPageJob>> = {}): Job<CrawlPageJob> {
  return {
    data: payload,
    attemptsMade: 0,
    opts: { attempts: 4 },
    ...overrides,
  } as Job<CrawlPageJob>;
}

function entry(status: 'RUNNING' | 'CANCELLING' = 'RUNNING') {
  return {
    id: ids.frontierEntryId,
    crawlRunId: ids.crawlRunId,
    workspaceId: ids.workspaceId,
    siteId: ids.siteId,
    url: 'https://sub.example.test/root',
    normalizedUrl: 'https://sub.example.test/root',
    path: '/root',
    depth: 0,
    discoverySource: 'ROOT',
    crawlRun: {
      status,
      robotsText: 'User-agent: *\nAllow: /',
      site: {
        baseUrl: 'https://example.test/',
        settings: {
          requestsPerSecond: 100,
          concurrency: 3,
          respectRobotsTxt: true,
          userAgent: 'SmartSEOBot',
          requestTimeoutMs: 1_234,
          ignoredQueryParams: ['utm_*'],
          allowedHosts: ['sub.example.test'],
          followSubdomains: false,
          excludedPathPatterns: ['/private/*'],
          maxDepth: 3,
          maxPages: 100,
        },
      },
    },
  };
}

function harness(
  options: {
    robotsAllowed?: boolean;
    robotsError?: CrawlerError;
    status?: 'RUNNING' | 'CANCELLING';
  } = {},
) {
  const repository = {
    claimFrontier: resolvedMock(entry(options.status)),
    cancelProcessing: resolvedMock(undefined),
    currentRunStatus: resolvedMock('RUNNING' as const),
    recordRobotsSkip: resolvedMock(undefined),
    recordSuccess: resolvedMock([]),
    markQueued: resolvedMock(undefined),
    releaseForRetry: resolvedMock(undefined),
    recordFailure: resolvedMock(undefined),
  };
  const get = resolvedMock({
    requestedUrl: 'https://sub.example.test/root',
    finalUrl: 'https://sub.example.test/root',
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'x-robots-tag': 'index, follow',
    },
    body: Buffer.from(
      '<html><head><title>Root</title></head><body><a href="/keep?utm_source=x">Keep</a><a href="/private/secret">Secret</a></body></html>',
    ),
    redirectChain: [],
    responseTimeMs: 5,
  });
  const robotsFor = options.robotsError
    ? testMock<unknown[], Promise<never>>(async () => {
        throw options.robotsError;
      })
    : resolvedMock({
        isAllowed: () => options.robotsAllowed ?? true,
        sitemaps: [],
      });
  const runtime = {
    config: { nodeEnv: 'test', maxLinksPerPage: 5_000 },
    pages: { get },
    robotsFor,
  };
  const limiter = {
    run: testMock(
      async (
        _host: string,
        _requestsPerSecond: number,
        _concurrency: number,
        operation: () => Promise<unknown>,
      ) => {
        void _host;
        void _requestsPerSecond;
        void _concurrency;
        return operation();
      },
    ),
  };
  const queue = {
    page: resolvedMock(undefined),
    finalization: resolvedMock(undefined),
  };
  const processor = new PageProcessor(
    repository as unknown as CrawlRepository,
    runtime as unknown as CrawlerRuntimeService,
    limiter as unknown as HostRateLimiter,
    queue as unknown as WorkerQueueService,
  );
  return { get, limiter, processor, queue, repository, robotsFor };
}

describe('PageProcessor safety and state transitions', () => {
  it('uses actual-origin robots, site timeout and excluded path patterns', async () => {
    const { get, processor, repository, robotsFor } = harness();

    await processor.process(job());

    expect(robotsFor.calls[0]).toEqual([
      'https://sub.example.test/root',
      'https://example.test/',
      'User-agent: *\nAllow: /',
      'SmartSEOBot',
      1_234,
    ]);
    expect(get.calls[0]).toEqual([
      'https://sub.example.test/root',
      expect.objectContaining({
        overallTimeoutMs: 1_234,
        allowedContentTypes: ['text/html', 'application/xhtml+xml'],
        redirectScope: {
          baseHost: 'example.test',
          allowedHosts: ['sub.example.test'],
          followSubdomains: false,
        },
        redirectPolicy: expect.any(Function),
      }),
    ]);
    const candidates = repository.recordSuccess.calls[0]?.[2];
    expect(candidates).toEqual([
      {
        url: 'https://sub.example.test/keep',
        normalizedUrl: 'https://sub.example.test/keep',
        path: '/keep',
        depth: 1,
        discoverySource: 'LINK',
      },
    ]);
  });

  it('records a robots skip without issuing the page request', async () => {
    const { get, processor, queue, repository } = harness({
      robotsAllowed: false,
    });

    await processor.process(job());

    expect(repository.recordRobotsSkip.calls).toHaveLength(1);
    expect(get.calls).toHaveLength(0);
    expect(queue.finalization.calls).toHaveLength(1);
  });

  it('releases the frontier and retries a transient robots fetch failure', async () => {
    const { processor, queue, repository } = harness({
      robotsError: new CrawlerError('FETCH_FAILED', 'robots temporarily unavailable', true, 503),
    });

    await expect(processor.process(job())).rejects.toMatchObject({
      code: 'FETCH_FAILED',
      retryable: true,
    });
    expect(repository.releaseForRetry.calls[0]).toEqual([
      ids.frontierEntryId,
      ids.crawlRunId,
      ids.workspaceId,
      ids.siteId,
    ]);
    expect(repository.recordFailure.calls).toHaveLength(0);
    expect(queue.finalization.calls).toHaveLength(0);
  });

  it('cancels an already claimed entry and requests idempotent finalization', async () => {
    const { get, processor, queue, repository } = harness({
      status: 'CANCELLING',
    });

    await processor.process(job());

    expect(repository.cancelProcessing.calls[0]).toEqual([
      ids.frontierEntryId,
      ids.crawlRunId,
      ids.workspaceId,
      ids.siteId,
    ]);
    expect(get.calls).toHaveLength(0);
    expect(queue.finalization.calls[0]).toEqual([
      {
        version: 1,
        crawlRunId: ids.crawlRunId,
        workspaceId: ids.workspaceId,
        siteId: ids.siteId,
        requestId: ids.requestId,
        idempotencyKey: `finalization-${ids.crawlRunId}`,
      },
    ]);
  });
});
