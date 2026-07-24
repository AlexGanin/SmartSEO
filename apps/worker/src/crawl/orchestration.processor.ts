import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import {
  crawlOrchestrationJobSchema,
  type CrawlDiscoverySource,
  type CrawlOrchestrationJob,
} from '@smart-seo/contracts';
import {
  CRAWL_JOB_TIMEOUT_MS,
  CRAWL_ORCHESTRATION_QUEUE,
  CrawlerError,
  decodeSitemapBody,
  isPathExcluded,
  isRetryableCrawlerError,
  isUrlInScope,
  normalizeUrl,
  parseRobots,
  parseSitemap,
  safeCrawlerErrorMessage,
} from '@smart-seo/crawler';
import type { Job } from 'bullmq';

import { WorkerQueueService } from '../queue/queue.service.js';
import { CrawlRepository, type FrontierCandidate } from './crawl.repository.js';
import { CrawlerRuntimeService } from './crawler-runtime.service.js';

const ROBOTS_CONTENT_TYPES = ['text/plain', 'text/html', 'application/octet-stream'];
const SITEMAP_CONTENT_TYPES = [
  'application/xml',
  'text/xml',
  'application/rss+xml',
  'application/gzip',
  'application/x-gzip',
  'application/octet-stream',
  'text/plain',
];

function isGzip(body: Buffer, url: string): boolean {
  return (
    url.toLowerCase().endsWith('.gz') || (body.length >= 2 && body[0] === 0x1f && body[1] === 0x8b)
  );
}

@Processor(CRAWL_ORCHESTRATION_QUEUE, { concurrency: 2 })
export class OrchestrationProcessor extends WorkerHost {
  private readonly logger = new Logger(OrchestrationProcessor.name);

  constructor(
    @Inject(CrawlRepository) private readonly repository: CrawlRepository,
    @Inject(CrawlerRuntimeService) private readonly runtime: CrawlerRuntimeService,
    @Inject(WorkerQueueService) private readonly queue: WorkerQueueService,
  ) {
    super();
  }

  async process(job: Job<CrawlOrchestrationJob>): Promise<void> {
    const payload = crawlOrchestrationJobSchema.parse(job.data);
    const jobDeadlineAt = Date.now() + CRAWL_JOB_TIMEOUT_MS;
    try {
      const run = await this.repository.claimOrchestration(
        payload.crawlRunId,
        payload.workspaceId,
        payload.siteId,
      );
      if (
        run === null ||
        run.site.settings === null ||
        ['CANCELLED', 'COMPLETED', 'FAILED'].includes(run.status)
      ) {
        return;
      }
      if (run.status === 'CANCELLING') {
        await this.queue.finalization({
          ...payload,
          idempotencyKey: `finalization-${payload.crawlRunId}`,
        });
        return;
      }
      const settings = run.site.settings;
      const baseUrl = normalizeUrl(run.site.baseUrl, {
        ignoredQueryParams: this.stringArray(settings.ignoredQueryParams),
      });
      const scope = {
        baseHost: new URL(baseUrl).hostname,
        allowedHosts: this.stringArray(settings.allowedHosts),
        followSubdomains: settings.followSubdomains,
      };
      const robotsUrl = new URL('/robots.txt', baseUrl).href;
      const robots = await this.fetchRobots(
        robotsUrl,
        settings.userAgent,
        settings.requestTimeoutMs,
        jobDeadlineAt,
      );

      const candidates: FrontierCandidate[] = [
        this.candidate(baseUrl, 0, 'ROOT', settings.ignoredQueryParams),
      ];
      const hasDeclaredSitemaps = robots.sitemaps.length > 0;
      const initialSitemaps = hasDeclaredSitemaps
        ? robots.sitemaps
        : [new URL('/sitemap.xml', baseUrl).href];
      const sitemapResult = await this.fetchSitemaps(
        initialSitemaps,
        !hasDeclaredSitemaps,
        scope,
        settings.ignoredQueryParams,
        settings.excludedPathPatterns,
        settings.requestTimeoutMs,
        Math.max(0, settings.maxPages - 1),
        jobDeadlineAt,
        payload.requestId,
      );
      candidates.push(...sitemapResult.candidates);
      const frontier = await this.repository.discover(
        run.id,
        run.workspaceId,
        run.siteId,
        candidates,
        robots.text,
        sitemapResult.incomplete ? ['SITEMAP_INCOMPLETE'] : [],
      );
      for (const entry of frontier) {
        await this.repository.markQueued(entry.id, run.id, run.workspaceId, run.siteId);
        try {
          await this.queue.page({
            version: 1,
            crawlRunId: run.id,
            workspaceId: run.workspaceId,
            siteId: run.siteId,
            requestId: payload.requestId,
            frontierEntryId: entry.id,
            idempotencyKey: `page-${entry.id}`,
          });
        } catch {
          this.logger.warn(`Page enqueue deferred requestId=${payload.requestId}`);
        }
      }
      if (frontier.length === 0) {
        await this.queue.finalization({
          ...payload,
          idempotencyKey: `finalization-${payload.crawlRunId}`,
        });
      }
    } catch (error: unknown) {
      const attempts = job.opts.attempts ?? 1;
      if (isRetryableCrawlerError(error) && job.attemptsMade + 1 < attempts) {
        throw error;
      }
      await this.repository.failRun(
        payload.crawlRunId,
        payload.workspaceId,
        payload.siteId,
        error instanceof CrawlerError ? error.code : 'ORCHESTRATION_FAILED',
        safeCrawlerErrorMessage(error),
      );
    }
  }

  private async fetchRobots(
    robotsUrl: string,
    userAgent: string,
    requestTimeoutMs: number,
    jobDeadlineAt: number,
  ): Promise<{ text: string; sitemaps: readonly string[] }> {
    const response = await this.runtime.metadata.get(robotsUrl, {
      overallTimeoutMs: this.remainingTimeout(requestTimeoutMs, jobDeadlineAt),
      allowedContentTypes: ROBOTS_CONTENT_TYPES,
      acceptMissingContentType: true,
      redirectScope: {
        baseHost: new URL(robotsUrl).hostname,
        allowedHosts: [],
        followSubdomains: false,
      },
      redirectPolicy: (target) => target.pathname === '/robots.txt',
      headers: { 'user-agent': userAgent, accept: 'text/plain,*/*;q=0.1' },
    });
    if (response.status >= 500) {
      throw new CrawlerError(
        'FETCH_FAILED',
        'robots.txt temporarily unavailable',
        true,
        response.status,
      );
    }
    if (response.status === 401 || response.status === 403) {
      const text = 'User-agent: *\nDisallow: /';
      return { text, sitemaps: [] };
    }
    if (response.status < 200 || response.status >= 300) {
      return { text: '', sitemaps: [] };
    }
    const text = response.body.toString('utf8');
    const parsed = parseRobots(robotsUrl, text);
    return { text, sitemaps: parsed.sitemaps };
  }

  private async fetchSitemaps(
    initialUrls: readonly string[],
    optionalInitialSitemap: boolean,
    scope: { baseHost: string; allowedHosts: readonly string[]; followSubdomains: boolean },
    ignoredQueryParams: unknown,
    excludedPathPatterns: unknown,
    requestTimeoutMs: number,
    maxPages: number,
    jobDeadlineAt: number,
    requestId: string,
  ): Promise<{ candidates: FrontierCandidate[]; incomplete: boolean }> {
    let incomplete = initialUrls.length > this.runtime.config.maxSitemaps;
    const queue = initialUrls
      .slice(0, this.runtime.config.maxSitemaps)
      .map((url) => ({ url, depth: 0, required: !optionalInitialSitemap }));
    const seen = new Set<string>();
    const pages = new Map<string, FrontierCandidate>();
    while (
      queue.length > 0 &&
      seen.size < this.runtime.config.maxSitemaps &&
      pages.size < maxPages
    ) {
      this.remainingTimeout(requestTimeoutMs, jobDeadlineAt);
      const current = queue.shift();
      if (current === undefined || current.depth > this.runtime.config.maxSitemapDepth) {
        continue;
      }
      let sitemapUrl: string;
      try {
        sitemapUrl = normalizeUrl(current.url);
      } catch {
        continue;
      }
      if (seen.has(sitemapUrl) || !isUrlInScope(sitemapUrl, scope)) {
        continue;
      }
      seen.add(sitemapUrl);
      try {
        const response = await this.runtime.metadata.get(sitemapUrl, {
          overallTimeoutMs: this.remainingTimeout(requestTimeoutMs, jobDeadlineAt),
          allowedContentTypes: SITEMAP_CONTENT_TYPES,
          acceptMissingContentType: true,
          redirectScope: scope,
          headers: { accept: 'application/xml,text/xml,application/gzip,*/*;q=0.1' },
        });
        if (response.status < 200 || response.status >= 300) {
          incomplete ||= current.required;
          continue;
        }
        const decoded = decodeSitemapBody(response.body, {
          gzip: isGzip(response.body, response.finalUrl),
          maxDecompressedBytes: this.runtime.config.maxSitemapBytes,
        });
        const remainingPages = Math.max(0, maxPages - pages.size);
        const remainingSitemaps = Math.max(
          0,
          this.runtime.config.maxSitemaps - seen.size - queue.length,
        );
        const document = parseSitemap(decoded.toString('utf8'), {
          maxUrls: remainingPages,
          maxSitemaps: remainingSitemaps,
        });
        incomplete ||= document.truncated;
        if (document.type === 'index') {
          if (current.depth < this.runtime.config.maxSitemapDepth) {
            for (const url of document.urls) {
              if (seen.size + queue.length >= this.runtime.config.maxSitemaps) {
                break;
              }
              queue.push({ url, depth: current.depth + 1, required: true });
            }
          } else if (document.urls.length > 0) {
            incomplete = true;
          }
          continue;
        }
        for (const url of document.urls) {
          if (pages.size >= maxPages) {
            break;
          }
          try {
            const normalized = normalizeUrl(url, {
              ignoredQueryParams: this.stringArray(ignoredQueryParams),
            });
            if (
              !isUrlInScope(normalized, scope) ||
              isPathExcluded(normalized, this.stringArray(excludedPathPatterns))
            ) {
              continue;
            }
            pages.set(normalized, this.candidate(normalized, 0, 'SITEMAP', ignoredQueryParams));
          } catch {
            // A malformed sitemap URL does not fail the whole crawl.
          }
        }
      } catch (error: unknown) {
        if (Date.now() >= jobDeadlineAt) {
          throw error;
        }
        const code = error instanceof CrawlerError ? error.code : 'SITEMAP_FAILED';
        incomplete ||= current.required;
        this.logger.warn(`Sitemap skipped code=${code} requestId=${requestId}`);
      }
    }
    incomplete ||= queue.some(({ required }) => required);
    return { candidates: [...pages.values()], incomplete };
  }

  private candidate(
    url: string,
    depth: number,
    source: CrawlDiscoverySource,
    ignoredQueryParams: unknown,
  ): FrontierCandidate {
    const normalizedUrl = normalizeUrl(url, {
      ignoredQueryParams: this.stringArray(ignoredQueryParams),
    });
    return {
      url: normalizedUrl,
      normalizedUrl,
      path: new URL(normalizedUrl).pathname,
      depth,
      discoverySource: source,
    };
  }

  private stringArray(value: unknown): string[] {
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : [];
  }

  private remainingTimeout(requestTimeoutMs: number, deadlineAt: number): number {
    const remaining = deadlineAt - Date.now();
    if (remaining <= 0) {
      throw new CrawlerError(
        'RESPONSE_TIMEOUT',
        'Crawler orchestration job exceeded its timeout',
        true,
      );
    }
    return Math.max(1, Math.min(requestTimeoutMs, remaining));
  }
}
