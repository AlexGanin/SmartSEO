import { Inject, Injectable } from '@nestjs/common';
import type { CrawlDiscoverySource } from '@smart-seo/contracts';
import type { HtmlAnalysis, IndexabilityReason, RedirectHop } from '@smart-seo/crawler';

import { WorkerDatabaseService } from '../database/database.service.js';

export interface FrontierCandidate {
  url: string;
  normalizedUrl: string;
  path: string;
  depth: number;
  discoverySource: CrawlDiscoverySource;
}

export interface PersistedFetch {
  fetchedUrl: string;
  finalUrl: string;
  httpStatus: number;
  contentType: string | null;
  responseTimeMs: number;
  sizeBytes: number;
  redirectChain: readonly RedirectHop[];
  xRobotsTag: readonly string[];
  robotsAllowed: boolean;
  indexability: {
    isIndexable: boolean;
    reasons: readonly IndexabilityReason[];
  };
  analysis: HtmlAnalysis;
  etag: string | null;
  lastModified: string | null;
}

@Injectable()
export class CrawlRepository {
  constructor(@Inject(WorkerDatabaseService) private readonly database: WorkerDatabaseService) {}

  async claimOrchestration(crawlRunId: string, workspaceId: string, siteId: string) {
    await this.database.client.crawlRun.updateMany({
      where: { id: crawlRunId, workspaceId, siteId, status: 'QUEUED' },
      data: { status: 'RUNNING', startedAt: new Date() },
    });
    return this.database.client.crawlRun.findFirst({
      where: { id: crawlRunId, workspaceId, siteId },
      include: { site: { include: { settings: true } } },
    });
  }

  discover(
    crawlRunId: string,
    workspaceId: string,
    siteId: string,
    candidates: readonly FrontierCandidate[],
    robotsText?: string,
  ) {
    return this.database.client.$transaction(async (transaction) => {
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${crawlRunId}, 0))`;
      const run = await transaction.crawlRun.findFirst({
        where: { id: crawlRunId, workspaceId, siteId },
        include: { site: { select: { settings: { select: { maxPages: true } } } } },
      });
      if (run === null || run.status !== 'RUNNING' || run.site.settings === null) {
        return [];
      }
      const remaining = Math.max(0, run.site.settings.maxPages - run.discoveredCount);
      const unique = [
        ...new Map(candidates.map((candidate) => [candidate.normalizedUrl, candidate])).values(),
      ];
      const accepted = unique.slice(0, remaining);
      const result =
        accepted.length === 0
          ? { count: 0 }
          : await transaction.crawlFrontier.createMany({
              data: accepted.map((candidate) => ({
                ...candidate,
                crawlRunId,
                workspaceId,
                siteId,
              })),
              skipDuplicates: true,
            });
      if (result.count > 0 || unique.length > remaining || robotsText !== undefined) {
        await transaction.crawlRun.update({
          where: {
            id_workspaceId_siteId: { id: crawlRunId, workspaceId, siteId },
          },
          data: {
            discoveredCount: { increment: result.count },
            ...(unique.length > remaining ? { limitReached: true } : {}),
            ...(robotsText === undefined
              ? {}
              : {
                  robotsText,
                  // This timestamp is the durable marker that robots persistence
                  // and initial discovery committed atomically under the run lock.
                  robotsFetchedAt: new Date(),
                }),
          },
        });
      }
      return transaction.crawlFrontier.findMany({
        where: { crawlRunId, workspaceId, siteId, status: 'DISCOVERED' },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: Math.max(1, run.site.settings.maxPages),
      });
    });
  }

  async markQueued(
    frontierEntryId: string,
    crawlRunId: string,
    workspaceId: string,
    siteId: string,
  ): Promise<void> {
    await this.database.client.$transaction(async (transaction) => {
      const updated = await transaction.crawlFrontier.updateMany({
        where: {
          id: frontierEntryId,
          crawlRunId,
          workspaceId,
          siteId,
          status: 'DISCOVERED',
        },
        data: { status: 'QUEUED', queuedAt: new Date() },
      });
      if (updated.count === 1) {
        await transaction.crawlRun.update({
          where: {
            id_workspaceId_siteId: { id: crawlRunId, workspaceId, siteId },
          },
          data: { queuedCount: { increment: 1 } },
        });
      }
    });
  }

  async claimFrontier(
    frontierEntryId: string,
    crawlRunId: string,
    workspaceId: string,
    siteId: string,
  ) {
    const claimed = await this.database.client.$transaction(async (transaction) => {
      const updated = await transaction.crawlFrontier.updateMany({
        where: {
          id: frontierEntryId,
          crawlRunId,
          workspaceId,
          siteId,
          status: 'QUEUED',
          crawlRun: { status: { in: ['RUNNING', 'CANCELLING'] } },
        },
        data: {
          status: 'PROCESSING',
          processingStartedAt: new Date(),
          attemptCount: { increment: 1 },
        },
      });
      if (updated.count === 1) {
        await transaction.crawlRun.updateMany({
          where: { id: crawlRunId, workspaceId, siteId, queuedCount: { gt: 0 } },
          data: { queuedCount: { decrement: 1 } },
        });
      }
      return updated.count;
    });
    if (claimed !== 1) {
      return null;
    }
    return this.database.client.crawlFrontier.findFirst({
      where: { id: frontierEntryId, crawlRunId, workspaceId, siteId },
      include: {
        crawlRun: {
          include: {
            site: { include: { settings: true } },
          },
        },
      },
    });
  }

  async currentRunStatus(
    crawlRunId: string,
    workspaceId: string,
  ): Promise<'RUNNING' | 'CANCELLING' | 'TERMINAL'> {
    const run = await this.database.client.crawlRun.findFirst({
      where: { id: crawlRunId, workspaceId },
      select: { status: true },
    });
    if (run?.status === 'RUNNING' || run?.status === 'CANCELLING') {
      return run.status;
    }
    return 'TERMINAL';
  }

  releaseForRetry(
    frontierEntryId: string,
    crawlRunId: string,
    workspaceId: string,
    siteId?: string,
  ) {
    return this.database.client.$transaction(async (transaction) => {
      const updated = await transaction.crawlFrontier.updateMany({
        where: {
          id: frontierEntryId,
          crawlRunId,
          workspaceId,
          ...(siteId === undefined ? {} : { siteId }),
          status: 'PROCESSING',
        },
        data: { status: 'QUEUED', processingStartedAt: null },
      });
      if (updated.count === 1) {
        await transaction.crawlRun.updateMany({
          where: {
            id: crawlRunId,
            workspaceId,
            ...(siteId === undefined ? {} : { siteId }),
          },
          data: { queuedCount: { increment: 1 } },
        });
      }
    });
  }

  async recordSuccess(
    entry: {
      id: string;
      crawlRunId: string;
      workspaceId: string;
      siteId: string;
      url: string;
      normalizedUrl: string;
      path: string;
      depth: number;
      discoverySource: CrawlDiscoverySource;
    },
    fetch: PersistedFetch,
    discoveredCandidates: readonly FrontierCandidate[],
    maxPages: number,
  ) {
    return this.database.client.$transaction(async (transaction) => {
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${entry.crawlRunId}, 0))`;
      const page = await transaction.page.upsert({
        where: {
          siteId_normalizedUrl: {
            siteId: entry.siteId,
            normalizedUrl: entry.normalizedUrl,
          },
        },
        create: {
          workspaceId: entry.workspaceId,
          siteId: entry.siteId,
          url: entry.url,
          normalizedUrl: entry.normalizedUrl,
          path: entry.path,
          lastCheckedAt: new Date(),
        },
        update: {
          url: entry.url,
          path: entry.path,
          lastDiscoveredAt: new Date(),
          lastCheckedAt: new Date(),
          removedAt: null,
        },
      });
      const existing = await transaction.pageSnapshot.findUnique({
        where: {
          crawlRunId_pageId: { crawlRunId: entry.crawlRunId, pageId: page.id },
        },
        select: { id: true },
      });
      if (existing !== null) {
        await transaction.crawlFrontier.updateMany({
          where: { id: entry.id, crawlRunId: entry.crawlRunId },
          data: { status: 'PROCESSED', pageId: page.id, processedAt: new Date() },
        });
        return [];
      }
      await transaction.pageSnapshot.create({
        data: {
          workspaceId: entry.workspaceId,
          siteId: entry.siteId,
          pageId: page.id,
          crawlRunId: entry.crawlRunId,
          fetchedUrl: fetch.fetchedUrl,
          finalUrl: fetch.finalUrl,
          httpStatus: fetch.httpStatus,
          contentType: fetch.contentType,
          responseTimeMs: fetch.responseTimeMs,
          sizeBytes: fetch.sizeBytes,
          redirectChain: fetch.redirectChain.map((hop) => ({
            status: hop.status,
            url: hop.url,
          })),
          title: fetch.analysis.title,
          description: fetch.analysis.description,
          h1: [...fetch.analysis.h1],
          canonicalUrl: fetch.analysis.canonicalUrl,
          metaRobots: [...fetch.analysis.metaRobots],
          xRobotsTag: [...fetch.xRobotsTag],
          language: fetch.analysis.language,
          wordCount: fetch.analysis.wordCount,
          internalLinksCount: fetch.analysis.internalLinksCount,
          externalLinksCount: fetch.analysis.externalLinksCount,
          crawlDepth: entry.depth,
          discoverySource: entry.discoverySource,
          robotsAllowed: fetch.robotsAllowed,
          isIndexable: fetch.indexability.isIndexable,
          indexabilityReasons: [...fetch.indexability.reasons],
          contentHash: fetch.analysis.contentHash,
          seoHash: fetch.analysis.seoHash,
          etag: fetch.etag,
          lastModified: fetch.lastModified,
        },
      });
      if (fetch.analysis.links.length > 0) {
        await transaction.pageLink.createMany({
          data: fetch.analysis.links.map((link) => ({
            crawlRunId: entry.crawlRunId,
            workspaceId: entry.workspaceId,
            siteId: entry.siteId,
            sourcePageId: page.id,
            targetUrl: link.url,
            type: link.type,
            rel: [...link.rel],
            anchorText: link.anchorText,
          })),
          skipDuplicates: true,
        });
      }
      const run = await transaction.crawlRun.findFirstOrThrow({
        where: {
          id: entry.crawlRunId,
          workspaceId: entry.workspaceId,
          siteId: entry.siteId,
        },
        select: { discoveredCount: true, status: true },
      });
      const uniqueCandidates = [
        ...new Map(
          discoveredCandidates.map((candidate) => [candidate.normalizedUrl, candidate]),
        ).values(),
      ];
      const remaining = run.status === 'RUNNING' ? Math.max(0, maxPages - run.discoveredCount) : 0;
      const accepted = uniqueCandidates.slice(0, remaining);
      const inserted =
        accepted.length === 0
          ? { count: 0 }
          : await transaction.crawlFrontier.createMany({
              data: accepted.map((candidate) => ({
                ...candidate,
                crawlRunId: entry.crawlRunId,
                workspaceId: entry.workspaceId,
                siteId: entry.siteId,
              })),
              skipDuplicates: true,
            });
      const terminal = await transaction.crawlFrontier.updateMany({
        where: { id: entry.id, crawlRunId: entry.crawlRunId, status: 'PROCESSING' },
        data: {
          status: 'PROCESSED',
          pageId: page.id,
          processedAt: new Date(),
          errorCode: null,
          errorMessage: null,
        },
      });
      if (terminal.count === 1) {
        await transaction.crawlRun.update({
          where: {
            id_workspaceId_siteId: {
              id: entry.crawlRunId,
              workspaceId: entry.workspaceId,
              siteId: entry.siteId,
            },
          },
          data: { processedCount: { increment: 1 }, successCount: { increment: 1 } },
        });
      }
      if (inserted.count > 0 || uniqueCandidates.length > remaining) {
        await transaction.crawlRun.update({
          where: {
            id_workspaceId_siteId: {
              id: entry.crawlRunId,
              workspaceId: entry.workspaceId,
              siteId: entry.siteId,
            },
          },
          data: {
            discoveredCount: { increment: inserted.count },
            ...(uniqueCandidates.length > remaining ? { limitReached: true } : {}),
          },
        });
      }
      return transaction.crawlFrontier.findMany({
        where: {
          crawlRunId: entry.crawlRunId,
          workspaceId: entry.workspaceId,
          siteId: entry.siteId,
          status: 'DISCOVERED',
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: Math.max(1, maxPages),
      });
    });
  }

  async recordFailure(
    entry: {
      id: string;
      crawlRunId: string;
      workspaceId: string;
      siteId: string;
      url: string;
      normalizedUrl: string;
      path: string;
      depth: number;
      discoverySource: CrawlDiscoverySource;
    },
    errorCode: string,
    errorMessage: string,
    httpStatus: number | null = null,
  ): Promise<void> {
    await this.recordTerminalError(entry, {
      frontierStatus: 'FAILED',
      errorCode,
      errorMessage,
      httpStatus,
      robotsAllowed: null,
      reasons: [
        ...(errorCode === 'UNSUPPORTED_CONTENT_TYPE'
          ? (['UNSUPPORTED_CONTENT_TYPE'] as const)
          : (['FETCH_FAILED'] as const)),
        ...(httpStatus !== null && (httpStatus < 200 || httpStatus >= 300)
          ? (['HTTP_NOT_2XX'] as const)
          : []),
      ],
      counter: 'errorCount',
    });
  }

  async recordRobotsSkip(entry: {
    id: string;
    crawlRunId: string;
    workspaceId: string;
    siteId: string;
    url: string;
    normalizedUrl: string;
    path: string;
    depth: number;
    discoverySource: CrawlDiscoverySource;
  }): Promise<void> {
    await this.recordTerminalError(entry, {
      frontierStatus: 'SKIPPED',
      errorCode: null,
      errorMessage: null,
      httpStatus: null,
      robotsAllowed: false,
      reasons: ['ROBOTS_DISALLOWED'],
      counter: 'skippedCount',
    });
  }

  private async recordTerminalError(
    entry: {
      id: string;
      crawlRunId: string;
      workspaceId: string;
      siteId: string;
      url: string;
      normalizedUrl: string;
      path: string;
      depth: number;
      discoverySource: CrawlDiscoverySource;
    },
    result: {
      frontierStatus: 'FAILED' | 'SKIPPED';
      errorCode: string | null;
      errorMessage: string | null;
      httpStatus: number | null;
      robotsAllowed: boolean | null;
      reasons: readonly IndexabilityReason[];
      counter: 'errorCount' | 'skippedCount';
    },
  ): Promise<void> {
    await this.database.client.$transaction(async (transaction) => {
      const page = await transaction.page.upsert({
        where: {
          siteId_normalizedUrl: {
            siteId: entry.siteId,
            normalizedUrl: entry.normalizedUrl,
          },
        },
        create: {
          workspaceId: entry.workspaceId,
          siteId: entry.siteId,
          url: entry.url,
          normalizedUrl: entry.normalizedUrl,
          path: entry.path,
          lastCheckedAt: result.frontierStatus === 'FAILED' ? new Date() : null,
        },
        update: {
          url: entry.url,
          lastDiscoveredAt: new Date(),
          ...(result.frontierStatus === 'FAILED' ? { lastCheckedAt: new Date() } : {}),
        },
      });
      const existing = await transaction.pageSnapshot.findUnique({
        where: {
          crawlRunId_pageId: { crawlRunId: entry.crawlRunId, pageId: page.id },
        },
        select: { id: true },
      });
      if (existing === null) {
        await transaction.pageSnapshot.create({
          data: {
            workspaceId: entry.workspaceId,
            siteId: entry.siteId,
            pageId: page.id,
            crawlRunId: entry.crawlRunId,
            fetchedUrl: entry.url,
            finalUrl: entry.url,
            httpStatus: result.httpStatus,
            contentType: null,
            redirectChain: [],
            h1: [],
            metaRobots: [],
            xRobotsTag: [],
            internalLinksCount: 0,
            externalLinksCount: 0,
            crawlDepth: entry.depth,
            discoverySource: entry.discoverySource,
            robotsAllowed: result.robotsAllowed,
            isIndexable: false,
            indexabilityReasons: [...result.reasons],
            fetchErrorCode: result.errorCode,
            fetchErrorMessage: result.errorMessage,
          },
        });
      }
      const terminal = await transaction.crawlFrontier.updateMany({
        where: { id: entry.id, crawlRunId: entry.crawlRunId, status: 'PROCESSING' },
        data: {
          status: result.frontierStatus,
          pageId: page.id,
          processedAt: new Date(),
          skipReason: result.frontierStatus === 'SKIPPED' ? 'ROBOTS_DISALLOWED' : null,
          errorCode: result.errorCode,
          errorMessage: result.errorMessage,
        },
      });
      if (terminal.count === 1) {
        await transaction.crawlRun.update({
          where: {
            id_workspaceId_siteId: {
              id: entry.crawlRunId,
              workspaceId: entry.workspaceId,
              siteId: entry.siteId,
            },
          },
          data: {
            processedCount: { increment: 1 },
            [result.counter]: { increment: 1 },
          },
        });
      }
    });
  }

  async cancelProcessing(
    entryId: string,
    crawlRunId: string,
    workspaceId: string,
    siteId: string,
  ): Promise<void> {
    await this.database.client.$transaction(async (transaction) => {
      const updated = await transaction.crawlFrontier.updateMany({
        where: { id: entryId, crawlRunId, workspaceId, siteId, status: 'PROCESSING' },
        data: {
          status: 'SKIPPED',
          skipReason: 'CRAWL_CANCELLED',
          processedAt: new Date(),
        },
      });
      if (updated.count === 1) {
        await transaction.crawlRun.update({
          where: {
            id_workspaceId_siteId: { id: crawlRunId, workspaceId, siteId },
          },
          data: { processedCount: { increment: 1 }, skippedCount: { increment: 1 } },
        });
      }
    });
  }

  async finalize(crawlRunId: string, workspaceId: string, siteId: string): Promise<boolean> {
    return this.database.client.$transaction(async (transaction) => {
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${crawlRunId}, 0))`;
      const run = await transaction.crawlRun.findFirst({
        where: { id: crawlRunId, workspaceId, siteId },
        select: { status: true, robotsFetchedAt: true },
      });
      if (run === null || ['CANCELLED', 'COMPLETED', 'FAILED'].includes(run.status)) {
        return true;
      }
      if (run.status === 'RUNNING' && run.robotsFetchedAt === null) {
        return false;
      }
      if (run.status === 'CANCELLING') {
        const queuedToSkip = await transaction.crawlFrontier.count({
          where: { crawlRunId, workspaceId, siteId, status: 'QUEUED' },
        });
        const skipped = await transaction.crawlFrontier.updateMany({
          where: {
            crawlRunId,
            workspaceId,
            siteId,
            status: { in: ['DISCOVERED', 'QUEUED'] },
          },
          data: {
            status: 'SKIPPED',
            skipReason: 'CRAWL_CANCELLED',
            processedAt: new Date(),
          },
        });
        if (skipped.count > 0) {
          await transaction.crawlRun.update({
            where: {
              id_workspaceId_siteId: { id: crawlRunId, workspaceId, siteId },
            },
            data: {
              processedCount: { increment: skipped.count },
              skippedCount: { increment: skipped.count },
              ...(queuedToSkip > 0 ? { queuedCount: { decrement: queuedToSkip } } : {}),
            },
          });
        }
      }
      const active = await transaction.crawlFrontier.count({
        where: {
          crawlRunId,
          workspaceId,
          siteId,
          status: { in: ['DISCOVERED', 'QUEUED', 'PROCESSING'] },
        },
      });
      if (active > 0) {
        return false;
      }
      const grouped = await transaction.crawlFrontier.groupBy({
        by: ['status'],
        where: { crawlRunId, workspaceId, siteId },
        _count: { _all: true },
      });
      const counts = new Map(grouped.map((group) => [group.status, group._count._all]));
      const discoveredCount = [...counts.values()].reduce((sum, count) => sum + count, 0);
      const successCount = counts.get('PROCESSED') ?? 0;
      const errorCount = counts.get('FAILED') ?? 0;
      const skippedCount = counts.get('SKIPPED') ?? 0;
      await transaction.crawlRun.updateMany({
        where: { id: crawlRunId, workspaceId, siteId, status: run.status },
        data: {
          status: run.status === 'CANCELLING' ? 'CANCELLED' : 'COMPLETED',
          finishedAt: new Date(),
          discoveredCount,
          queuedCount: 0,
          processedCount: successCount + errorCount + skippedCount,
          successCount,
          errorCount,
          skippedCount,
        },
      });
      return true;
    });
  }

  failRun(
    crawlRunId: string,
    workspaceId: string,
    siteId: string,
    errorCode: string,
    errorMessage: string,
  ) {
    return this.database.client.crawlRun.updateMany({
      where: {
        id: crawlRunId,
        workspaceId,
        siteId,
        status: { in: ['QUEUED', 'RUNNING'] },
      },
      data: {
        status: 'FAILED',
        errorCode,
        errorMessage,
        finishedAt: new Date(),
      },
    });
  }

  queuedRuns() {
    return this.database.client.crawlRun.findMany({
      where: {
        OR: [{ status: 'QUEUED' }, { status: 'RUNNING', robotsFetchedAt: null }],
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
  }

  discoveredFrontier() {
    return this.database.client.crawlFrontier.findMany({
      where: { status: 'DISCOVERED', crawlRun: { status: 'RUNNING' } },
      orderBy: { createdAt: 'asc' },
      take: 1_000,
    });
  }

  async recoverStale(staleBefore: Date): Promise<void> {
    const entries = await this.database.client.crawlFrontier.findMany({
      where: {
        status: 'PROCESSING',
        processingStartedAt: { lt: staleBefore },
        crawlRun: { status: 'RUNNING' },
      },
      select: { id: true, crawlRunId: true, workspaceId: true, siteId: true },
      take: 1_000,
    });
    for (const entry of entries) {
      await this.releaseForRetry(entry.id, entry.crawlRunId, entry.workspaceId, entry.siteId);
    }
  }

  queuedFrontier() {
    return this.database.client.crawlFrontier.findMany({
      where: { status: 'QUEUED', crawlRun: { status: 'RUNNING' } },
      orderBy: { createdAt: 'asc' },
      take: 1_000,
    });
  }

  finalizableRuns() {
    return this.database.client.crawlRun.findMany({
      where: {
        OR: [{ status: 'RUNNING', robotsFetchedAt: { not: null } }, { status: 'CANCELLING' }],
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
  }
}
