import { jest } from '@jest/globals';
import type { CrawlOrchestrationJob } from '@smart-seo/contracts';
import type { Job } from 'bullmq';

import { OrchestrationProcessor } from '../src/crawl/orchestration.processor.js';
import type { CrawlRepository } from '../src/crawl/crawl.repository.js';
import type { CrawlerRuntimeService } from '../src/crawl/crawler-runtime.service.js';
import type { WorkerQueueService } from '../src/queue/queue.service.js';

const crawlRunId = 'ca09583c-160d-43a5-a5a8-81dd4013bf21';
const workspaceId = 'ba09583c-160d-43a5-a5a8-81dd4013bf22';
const siteId = 'aa09583c-160d-43a5-a5a8-81dd4013bf23';

function job(): Job<CrawlOrchestrationJob> {
  return {
    data: {
      version: 1,
      crawlRunId,
      workspaceId,
      siteId,
      requestId: 'da09583c-160d-43a5-a5a8-81dd4013bf24',
      idempotencyKey: `orchestration-${crawlRunId}`,
    },
    attemptsMade: 0,
    opts: { attempts: 1 },
  } as Job<CrawlOrchestrationJob>;
}

function setup(robotsText: string) {
  const discover = jest.fn<(...args: unknown[]) => Promise<unknown[]>>().mockResolvedValue([]);
  const repository = {
    claimOrchestration: jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue({
      id: crawlRunId,
      workspaceId,
      siteId,
      status: 'RUNNING',
      site: {
        baseUrl: 'https://example.test/',
        settings: {
          ignoredQueryParams: [],
          allowedHosts: [],
          followSubdomains: false,
          excludedPathPatterns: [],
          requestTimeoutMs: 5_000,
          maxPages: 100,
          userAgent: 'SmartSEOBot',
        },
      },
    }),
    discover,
    failRun: jest.fn(),
  } as unknown as CrawlRepository;
  const get = jest
    .fn<(...args: unknown[]) => Promise<unknown>>()
    .mockResolvedValueOnce({
      status: 200,
      body: Buffer.from(robotsText),
      finalUrl: 'https://example.test/robots.txt',
    })
    .mockResolvedValueOnce({
      status: 404,
      body: Buffer.alloc(0),
      finalUrl: 'https://example.test/sitemap.xml',
    });
  const runtime = {
    metadata: { get },
    config: {
      maxSitemaps: 100,
      maxSitemapDepth: 3,
      maxSitemapBytes: 10_485_760,
    },
  } as unknown as CrawlerRuntimeService;
  const queue = {
    page: jest.fn(),
    finalization: jest.fn<(...args: unknown[]) => Promise<void>>().mockResolvedValue(undefined),
  } as unknown as WorkerQueueService;

  return {
    discover,
    processor: new OrchestrationProcessor(repository, runtime, queue),
  };
}

describe('crawl orchestration sitemap coverage', () => {
  it('does not make a link crawl partial when the optional sitemap fallback is absent', async () => {
    const { discover, processor } = setup('User-agent: *\nAllow: /');

    await processor.process(job());

    expect(discover).toHaveBeenCalledWith(
      crawlRunId,
      workspaceId,
      siteId,
      expect.any(Array),
      'User-agent: *\nAllow: /',
      [],
    );
  });

  it('marks coverage partial when a robots-declared sitemap is unavailable', async () => {
    const { discover, processor } = setup(
      'User-agent: *\nAllow: /\nSitemap: https://example.test/sitemap.xml',
    );

    await processor.process(job());

    expect(discover).toHaveBeenCalledWith(
      crawlRunId,
      workspaceId,
      siteId,
      expect.any(Array),
      expect.any(String),
      ['SITEMAP_INCOMPLETE'],
    );
  });
});
