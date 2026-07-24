import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { crawlPageJobSchema, type CrawlPageJob } from '@smart-seo/contracts';
import {
  CRAWL_JOB_TIMEOUT_MS,
  CRAWL_PAGES_QUEUE,
  CrawlerError,
  analyzeHtml,
  determineIndexability,
  isPathExcluded,
  isRetryableCrawlerError,
  normalizeUrl,
  safeCrawlerErrorMessage,
} from '@smart-seo/crawler';
import type { Job } from 'bullmq';

import { WorkerQueueService } from '../queue/queue.service.js';
import { CrawlRepository, type FrontierCandidate } from './crawl.repository.js';
import { CrawlerRuntimeService } from './crawler-runtime.service.js';
import { HostRateLimiter } from './host-rate-limiter.js';

const HTML_TYPES = ['text/html', 'application/xhtml+xml'];

function directives(value: string | undefined): string[] {
  return [
    ...new Set(
      (value ?? '')
        .split(/[,\s]+/u)
        .map((item) => item.trim().toLowerCase().slice(0, 255))
        .filter(Boolean)
        .slice(0, 100),
    ),
  ];
}

@Processor(CRAWL_PAGES_QUEUE, { concurrency: 20 })
export class PageProcessor extends WorkerHost {
  private readonly logger = new Logger(PageProcessor.name);

  constructor(
    @Inject(CrawlRepository) private readonly repository: CrawlRepository,
    @Inject(CrawlerRuntimeService) private readonly runtime: CrawlerRuntimeService,
    @Inject(HostRateLimiter) private readonly limiter: HostRateLimiter,
    @Inject(WorkerQueueService) private readonly queue: WorkerQueueService,
  ) {
    super();
  }

  async process(job: Job<CrawlPageJob>): Promise<void> {
    const payload = crawlPageJobSchema.parse(job.data);
    const jobDeadlineAt = Date.now() + CRAWL_JOB_TIMEOUT_MS;
    const entry = await this.repository.claimFrontier(
      payload.frontierEntryId,
      payload.crawlRunId,
      payload.workspaceId,
      payload.siteId,
    );
    if (entry === null || entry.crawlRun.site.settings === null) {
      return;
    }
    const settings = entry.crawlRun.site.settings;
    const scope = {
      baseHost: new URL(entry.crawlRun.site.baseUrl).hostname,
      allowedHosts: this.stringArray(settings.allowedHosts),
      followSubdomains: settings.followSubdomains,
    };
    const enforceRobots = this.runtime.config.nodeEnv === 'production' || settings.respectRobotsTxt;
    if (entry.crawlRun.status === 'CANCELLING') {
      await this.repository.cancelProcessing(
        entry.id,
        entry.crawlRunId,
        entry.workspaceId,
        entry.siteId,
      );
      await this.enqueueFinalization(payload);
      return;
    }
    try {
      await this.limiter.run(
        new URL(entry.url).hostname,
        settings.requestsPerSecond,
        settings.concurrency,
        async () => {
          if (
            (await this.repository.currentRunStatus(entry.crawlRunId, entry.workspaceId)) !==
            'RUNNING'
          ) {
            await this.repository.cancelProcessing(
              entry.id,
              entry.crawlRunId,
              entry.workspaceId,
              entry.siteId,
            );
            return;
          }
          if (enforceRobots) {
            const robots = await this.runtime.robotsFor(
              entry.url,
              entry.crawlRun.site.baseUrl,
              entry.crawlRun.robotsText ?? '',
              settings.userAgent,
              this.remainingTimeout(settings.requestTimeoutMs, jobDeadlineAt),
            );
            if (!robots.isAllowed(entry.url, settings.userAgent)) {
              await this.repository.recordRobotsSkip(entry);
              return;
            }
          }
          const controller = new AbortController();
          let checking = false;
          const cancellationPoll = setInterval(() => {
            if (checking) {
              return;
            }
            checking = true;
            void this.repository
              .currentRunStatus(entry.crawlRunId, entry.workspaceId)
              .then((status) => {
                if (status !== 'RUNNING') {
                  controller.abort();
                }
              })
              .catch(() => {
                controller.abort();
              })
              .finally(() => {
                checking = false;
              });
          }, 250);
          try {
            const response = await this.runtime.pages.get(entry.url, {
              signal: controller.signal,
              overallTimeoutMs: this.remainingTimeout(settings.requestTimeoutMs, jobDeadlineAt),
              allowedContentTypes: HTML_TYPES,
              redirectScope: scope,
              ...(enforceRobots
                ? {
                    redirectPolicy: async (target: URL) => {
                      const robots = await this.runtime.robotsFor(
                        target.href,
                        entry.crawlRun.site.baseUrl,
                        entry.crawlRun.robotsText ?? '',
                        settings.userAgent,
                        this.remainingTimeout(settings.requestTimeoutMs, jobDeadlineAt),
                      );
                      if (!robots.isAllowed(target.href, settings.userAgent)) {
                        throw new CrawlerError(
                          'ROBOTS_DISALLOWED',
                          'Redirect target is disallowed by robots.txt',
                        );
                      }
                      return true;
                    },
                  }
                : {}),
              headers: {
                'user-agent': settings.userAgent,
                accept: 'text/html,application/xhtml+xml',
              },
            });
            if (response.status === 429 || response.status >= 500) {
              throw new CrawlerError(
                'FETCH_FAILED',
                'Page returned a transient HTTP status',
                true,
                response.status,
              );
            }
            const ignoredQueryParams = this.stringArray(settings.ignoredQueryParams);
            const analysis = analyzeHtml(response.body, {
              documentUrl: response.finalUrl,
              ignoredQueryParams,
              maxLinks: this.runtime.config.maxLinksPerPage,
              scope,
            });
            const xRobotsTag = directives(response.headers['x-robots-tag']);
            const indexability = determineIndexability({
              fetchedUrl: entry.url,
              finalUrl: response.finalUrl,
              httpStatus: response.status,
              contentType: response.headers['content-type'] ?? null,
              robotsAllowed: true,
              metaRobots: analysis.metaRobots,
              xRobotsTag,
              canonicalUrl: analysis.canonicalUrl,
            });
            const candidates: FrontierCandidate[] =
              entry.depth < settings.maxDepth
                ? analysis.links
                    .filter(
                      (link) =>
                        link.type === 'INTERNAL' &&
                        !isPathExcluded(link.url, this.stringArray(settings.excludedPathPatterns)),
                    )
                    .map((link) => {
                      const normalizedUrl = normalizeUrl(link.url, { ignoredQueryParams });
                      return {
                        url: normalizedUrl,
                        normalizedUrl,
                        path: new URL(normalizedUrl).pathname,
                        depth: entry.depth + 1,
                        discoverySource: 'LINK',
                      };
                    })
                : [];
            const discovered = await this.repository.recordSuccess(
              entry,
              {
                fetchedUrl: entry.url,
                finalUrl: response.finalUrl,
                httpStatus: response.status,
                contentType: response.headers['content-type']?.slice(0, 255) ?? null,
                responseTimeMs: response.responseTimeMs,
                sizeBytes: response.body.byteLength,
                redirectChain: response.redirectChain,
                xRobotsTag,
                robotsAllowed: true,
                indexability,
                analysis,
                etag: response.headers['etag']?.slice(0, 1_000) ?? null,
                lastModified: response.headers['last-modified']?.slice(0, 255) ?? null,
              },
              candidates,
              settings.maxPages,
              [
                ...(analysis.linksTruncated ? (['LINK_EXTRACTION_TRUNCATED'] as const) : []),
                ...(entry.depth >= settings.maxDepth && analysis.internalLinksCount > 0
                  ? (['DEPTH_LIMIT_REACHED'] as const)
                  : []),
              ],
            );
            for (const candidate of discovered) {
              await this.repository.markQueued(
                candidate.id,
                entry.crawlRunId,
                entry.workspaceId,
                entry.siteId,
              );
              try {
                await this.queue.page({
                  ...payload,
                  frontierEntryId: candidate.id,
                  idempotencyKey: `page-${candidate.id}`,
                });
              } catch {
                this.logger.warn(`Page enqueue deferred requestId=${payload.requestId}`);
              }
            }
          } finally {
            clearInterval(cancellationPoll);
          }
        },
        jobDeadlineAt,
      );
      await this.enqueueFinalization(payload);
    } catch (error: unknown) {
      const status = await this.repository.currentRunStatus(entry.crawlRunId, entry.workspaceId);
      if (status !== 'RUNNING') {
        await this.repository.cancelProcessing(
          entry.id,
          entry.crawlRunId,
          entry.workspaceId,
          entry.siteId,
        );
        await this.enqueueFinalization(payload);
        return;
      }
      if (error instanceof CrawlerError && error.code === 'ROBOTS_DISALLOWED') {
        await this.repository.recordRobotsSkip(entry);
        await this.enqueueFinalization(payload);
        return;
      }
      const attempts = job.opts.attempts ?? 1;
      if (isRetryableCrawlerError(error) && job.attemptsMade + 1 < attempts) {
        await this.repository.releaseForRetry(
          entry.id,
          entry.crawlRunId,
          entry.workspaceId,
          entry.siteId,
        );
        throw error;
      }
      await this.repository.recordFailure(
        entry,
        error instanceof CrawlerError ? error.code : 'FETCH_FAILED',
        safeCrawlerErrorMessage(error),
        error instanceof CrawlerError ? error.httpStatus : null,
      );
      await this.enqueueFinalization(payload);
    }
  }

  private async enqueueFinalization(payload: CrawlPageJob): Promise<void> {
    try {
      await this.queue.finalization({
        version: 1,
        crawlRunId: payload.crawlRunId,
        workspaceId: payload.workspaceId,
        siteId: payload.siteId,
        requestId: payload.requestId,
        idempotencyKey: `finalization-${payload.crawlRunId}`,
      });
    } catch {
      this.logger.warn(`Finalization enqueue deferred requestId=${payload.requestId}`);
    }
  }

  private stringArray(value: unknown): string[] {
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : [];
  }

  private remainingTimeout(requestTimeoutMs: number, deadlineAt: number): number {
    const remaining = deadlineAt - Date.now();
    if (remaining <= 0) {
      throw new CrawlerError('RESPONSE_TIMEOUT', 'Crawler page job exceeded its timeout', true);
    }
    return Math.max(1, Math.min(requestTimeoutMs, remaining));
  }
}
