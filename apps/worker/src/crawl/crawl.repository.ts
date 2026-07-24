import { Inject, Injectable } from '@nestjs/common';
import type { CrawlCoverageIssue, CrawlDiscoverySource } from '@smart-seo/contracts';
import type { HtmlAnalysis, IndexabilityReason, RedirectHop } from '@smart-seo/crawler';

import { WorkerDatabaseService } from '../database/database.service.js';
import { comparisonState, mergeCoverageIssues } from './audit-diff.js';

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
    return this.database.client.$transaction(async (transaction) => {
      await transaction.$queryRaw`
        SELECT ss.site_id
        FROM site_settings ss
        INNER JOIN sites s
          ON s.id = ss.site_id
         AND s.workspace_id = ss.workspace_id
        INNER JOIN projects p
          ON p.id = s.project_id
         AND p.workspace_id = s.workspace_id
        INNER JOIN workspaces w
          ON w.id = s.workspace_id
        WHERE ss.site_id = ${siteId}::uuid
          AND ss.workspace_id = ${workspaceId}::uuid
        FOR UPDATE OF ss, s, p, w
      `;
      const claimed = await transaction.$executeRaw`
        UPDATE crawl_runs cr
        SET
          status = 'RUNNING',
          started_at = CURRENT_TIMESTAMP
        FROM site_settings ss
        INNER JOIN sites s
          ON s.id = ss.site_id
         AND s.workspace_id = ss.workspace_id
        INNER JOIN projects p
          ON p.id = s.project_id
         AND p.workspace_id = s.workspace_id
        INNER JOIN workspaces w
          ON w.id = s.workspace_id
        WHERE cr.id = ${crawlRunId}::uuid
          AND cr.workspace_id = ${workspaceId}::uuid
          AND cr.site_id = ${siteId}::uuid
          AND cr.status = 'QUEUED'
          AND ss.site_id = cr.site_id
          AND ss.workspace_id = cr.workspace_id
          AND ss.crawl_enabled = true
          AND s.status = 'ACTIVE'
          AND s.deleted_at IS NULL
          AND p.deleted_at IS NULL
          AND w.deleted_at IS NULL
          AND (
            cr.trigger <> 'SCHEDULED'
            OR (
              ss.schedule_cron IS NOT NULL
              AND cr.schedule_revision = ss.schedule_revision
            )
          )
      `;
      if (claimed === 0) {
        await transaction.crawlRun.updateMany({
          where: { id: crawlRunId, workspaceId, siteId, status: 'QUEUED' },
          data: {
            status: 'CANCELLED',
            finishedAt: new Date(),
            errorCode: 'CRAWL_START_CONDITIONS_CHANGED',
            errorMessage: 'Crawl settings changed before the run started',
          },
        });
      }
      return transaction.crawlRun.findFirst({
        where: { id: crawlRunId, workspaceId, siteId },
        include: { site: { include: { settings: true } } },
      });
    });
  }

  discover(
    crawlRunId: string,
    workspaceId: string,
    siteId: string,
    candidates: readonly FrontierCandidate[],
    robotsText?: string,
    coverageIssues: readonly CrawlCoverageIssue[] = [],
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
            coverageIssues: mergeCoverageIssues(run.coverageIssues, [
              ...coverageIssues,
              ...(unique.length > remaining ? (['MAX_PAGES_REACHED'] as const) : []),
            ]),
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
    coverageIssues: readonly CrawlCoverageIssue[] = [],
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
        select: { discoveredCount: true, status: true, coverageIssues: true },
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
            coverageIssues: mergeCoverageIssues(run.coverageIssues, [
              ...coverageIssues,
              ...(uniqueCandidates.length > remaining ? (['MAX_PAGES_REACHED'] as const) : []),
            ]),
          },
        });
      } else if (coverageIssues.length > 0) {
        await transaction.crawlRun.update({
          where: {
            id_workspaceId_siteId: {
              id: entry.crawlRunId,
              workspaceId: entry.workspaceId,
              siteId: entry.siteId,
            },
          },
          data: {
            coverageIssues: mergeCoverageIssues(run.coverageIssues, coverageIssues),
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
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${siteId}, 2))`;
      const run = await transaction.crawlRun.findFirst({
        where: { id: crawlRunId, workspaceId, siteId },
        select: {
          id: true,
          status: true,
          robotsFetchedAt: true,
          createdAt: true,
          isFullCrawl: true,
          limitReached: true,
          coverageIssues: true,
        },
      });
      if (run === null || run.status === 'CANCELLED' || run.status === 'FAILED') {
        return true;
      }
      const existingSummary = await transaction.crawlRunSummary.findFirst({
        where: { crawlRunId, workspaceId, siteId },
        select: { crawlRunId: true },
      });
      if (existingSummary !== null) {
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
      if (run.status !== 'COMPLETED') {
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
      if (run.status === 'CANCELLING') {
        await transaction.crawlRun.updateMany({
          where: { id: crawlRunId, workspaceId, siteId, status: 'CANCELLING' },
          data: {
            status: 'CANCELLED',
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
      }

      const finalCoverageIssues = mergeCoverageIssues(run.coverageIssues, [
        ...(run.limitReached ? (['MAX_PAGES_REACHED'] as const) : []),
        ...(errorCount > 0 ? (['FETCH_ERRORS'] as const) : []),
      ]);
      if (run.status !== 'COMPLETED') {
        await transaction.crawlRun.updateMany({
          where: { id: crawlRunId, workspaceId, siteId, status: 'RUNNING' },
          data: {
            status: 'COMPLETED',
            finishedAt: new Date(),
            discoveredCount,
            queuedCount: 0,
            processedCount: successCount + errorCount + skippedCount,
            successCount,
            errorCount,
            skippedCount,
            coverageIssues: finalCoverageIssues,
          },
        });
      }

      const baseline = run.isFullCrawl
        ? await transaction.crawlRun.findFirst({
            where: {
              workspaceId,
              siteId,
              id: { not: crawlRunId },
              status: 'COMPLETED',
              isFullCrawl: true,
              limitReached: false,
              errorCount: 0,
              coverageIssues: { equals: [] },
              createdAt: { lt: run.createdAt },
            },
            orderBy: [{ finishedAt: 'desc' }, { id: 'desc' }],
            select: { id: true },
          })
        : null;
      const removalSafe =
        run.isFullCrawl &&
        !run.limitReached &&
        errorCount === 0 &&
        finalCoverageIssues.length === 0;

      await transaction.$executeRaw`
        INSERT INTO page_audit_states (
          page_id,
          workspace_id,
          site_id,
          latest_snapshot_id,
          latest_crawl_run_id,
          latest_successful_snapshot_id,
          http_status,
          title,
          is_indexable,
          indexability_reasons,
          discovery_source,
          canonical_url,
          canonical_to_other,
          robots_allowed,
          has_noindex,
          has_fetch_error,
          fetch_error_code,
          last_checked_at,
          updated_at
        )
        SELECT
          ps.page_id,
          ps.workspace_id,
          ps.site_id,
          ps.id,
          ps.crawl_run_id,
          CASE WHEN ps.fetch_error_code IS NULL THEN ps.id ELSE NULL END,
          ps.http_status,
          ps.title,
          ps.is_indexable,
          ps.indexability_reasons,
          ps.discovery_source,
          ps.canonical_url,
          ps.canonical_url IS NOT NULL
            AND ps.canonical_url <> p.normalized_url
            AND ps.canonical_url <> ps.final_url,
          ps.robots_allowed,
          EXISTS (
            SELECT 1
            FROM jsonb_array_elements_text(ps.meta_robots || ps.x_robots_tag) directive
            WHERE lower(directive) = 'noindex'
          ),
          ps.fetch_error_code IS NOT NULL,
          ps.fetch_error_code,
          ps.created_at,
          CURRENT_TIMESTAMP
        FROM page_snapshots ps
        INNER JOIN pages p
          ON p.id = ps.page_id
         AND p.workspace_id = ps.workspace_id
         AND p.site_id = ps.site_id
        WHERE ps.crawl_run_id = ${crawlRunId}::uuid
          AND ps.workspace_id = ${workspaceId}::uuid
          AND ps.site_id = ${siteId}::uuid
        ON CONFLICT (page_id) DO UPDATE SET
          latest_snapshot_id = EXCLUDED.latest_snapshot_id,
          latest_crawl_run_id = EXCLUDED.latest_crawl_run_id,
          latest_successful_snapshot_id = CASE
            WHEN EXCLUDED.has_fetch_error
              THEN page_audit_states.latest_successful_snapshot_id
            ELSE EXCLUDED.latest_successful_snapshot_id
          END,
          http_status = EXCLUDED.http_status,
          title = CASE
            WHEN EXCLUDED.has_fetch_error THEN page_audit_states.title
            ELSE EXCLUDED.title
          END,
          is_indexable = CASE
            WHEN EXCLUDED.has_fetch_error THEN page_audit_states.is_indexable
            ELSE EXCLUDED.is_indexable
          END,
          indexability_reasons = CASE
            WHEN EXCLUDED.has_fetch_error THEN page_audit_states.indexability_reasons
            ELSE EXCLUDED.indexability_reasons
          END,
          discovery_source = EXCLUDED.discovery_source,
          canonical_url = CASE
            WHEN EXCLUDED.has_fetch_error THEN page_audit_states.canonical_url
            ELSE EXCLUDED.canonical_url
          END,
          canonical_to_other = CASE
            WHEN EXCLUDED.has_fetch_error THEN page_audit_states.canonical_to_other
            ELSE EXCLUDED.canonical_to_other
          END,
          robots_allowed = CASE
            WHEN EXCLUDED.has_fetch_error THEN page_audit_states.robots_allowed
            ELSE EXCLUDED.robots_allowed
          END,
          has_noindex = CASE
            WHEN EXCLUDED.has_fetch_error THEN page_audit_states.has_noindex
            ELSE EXCLUDED.has_noindex
          END,
          has_fetch_error = EXCLUDED.has_fetch_error,
          fetch_error_code = EXCLUDED.fetch_error_code,
          last_checked_at = EXCLUDED.last_checked_at,
          updated_at = CURRENT_TIMESTAMP
        WHERE page_audit_states.last_checked_at IS NULL
           OR page_audit_states.last_checked_at <= EXCLUDED.last_checked_at
      `;

      await transaction.$executeRaw`
        UPDATE pages p
        SET removed_at = NULL
        WHERE p.workspace_id = ${workspaceId}::uuid
          AND p.site_id = ${siteId}::uuid
          AND EXISTS (
            SELECT 1
            FROM page_snapshots ps
            WHERE ps.crawl_run_id = ${crawlRunId}::uuid
              AND ps.workspace_id = p.workspace_id
              AND ps.site_id = p.site_id
              AND ps.page_id = p.id
          )
      `;
      if (removalSafe) {
        await transaction.$executeRaw`
          UPDATE pages p
          SET removed_at = COALESCE(p.removed_at, CURRENT_TIMESTAMP)
          WHERE p.workspace_id = ${workspaceId}::uuid
            AND p.site_id = ${siteId}::uuid
            AND NOT EXISTS (
              SELECT 1
              FROM page_snapshots ps
              WHERE ps.crawl_run_id = ${crawlRunId}::uuid
                AND ps.workspace_id = p.workspace_id
                AND ps.site_id = p.site_id
                AND ps.page_id = p.id
            )
        `;
      }

      if (baseline !== null) {
        await transaction.$executeRaw`
          WITH baseline_snapshots AS (
            SELECT *
            FROM page_snapshots
            WHERE crawl_run_id = ${baseline.id}::uuid
              AND workspace_id = ${workspaceId}::uuid
              AND site_id = ${siteId}::uuid
          ),
          current_snapshots AS (
            SELECT *
            FROM page_snapshots
            WHERE crawl_run_id = ${crawlRunId}::uuid
              AND workspace_id = ${workspaceId}::uuid
              AND site_id = ${siteId}::uuid
          ),
          paired AS (
            SELECT
              COALESCE(a.page_id, b.page_id) AS page_id,
              b.id AS before_snapshot_id,
              a.id AS after_snapshot_id,
              (
                CASE WHEN b.id IS NULL AND a.id IS NOT NULL
                  THEN '["ADDED"]'::jsonb ELSE '[]'::jsonb END
                || CASE WHEN ${removalSafe} AND b.id IS NOT NULL AND a.id IS NULL
                  THEN '["REMOVED"]'::jsonb ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL AND b.http_status IS DISTINCT FROM a.http_status
                  THEN '["HTTP_STATUS_CHANGED"]'::jsonb ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL AND b.final_url IS DISTINCT FROM a.final_url
                  THEN '["REDIRECT_TARGET_CHANGED"]'::jsonb ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL
                    AND b.is_indexable IS DISTINCT FROM a.is_indexable
                  THEN '["INDEXABILITY_CHANGED"]'::jsonb ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL AND b.title IS DISTINCT FROM a.title
                  THEN '["TITLE_CHANGED"]'::jsonb ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL
                    AND b.description IS DISTINCT FROM a.description
                  THEN '["DESCRIPTION_CHANGED"]'::jsonb ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL AND b.h1 IS DISTINCT FROM a.h1
                  THEN '["H1_CHANGED"]'::jsonb ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL
                    AND b.canonical_url IS DISTINCT FROM a.canonical_url
                  THEN '["CANONICAL_CHANGED"]'::jsonb ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL
                    AND (
                      b.robots_allowed IS DISTINCT FROM a.robots_allowed
                      OR b.meta_robots IS DISTINCT FROM a.meta_robots
                      OR b.x_robots_tag IS DISTINCT FROM a.x_robots_tag
                    )
                  THEN '["ROBOTS_CHANGED"]'::jsonb ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL
                    AND b.content_hash IS DISTINCT FROM a.content_hash
                  THEN '["CONTENT_CHANGED"]'::jsonb ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL AND b.seo_hash IS DISTINCT FROM a.seo_hash
                  THEN '["SEO_CHANGED"]'::jsonb ELSE '[]'::jsonb END
              ) AS codes,
              (
                CASE WHEN b.id IS NULL AND a.id IS NOT NULL
                  THEN jsonb_build_array(jsonb_build_object(
                    'code', 'ADDED', 'before', NULL, 'after', a.final_url
                  )) ELSE '[]'::jsonb END
                || CASE WHEN ${removalSafe} AND b.id IS NOT NULL AND a.id IS NULL
                  THEN jsonb_build_array(jsonb_build_object(
                    'code', 'REMOVED', 'before', b.final_url, 'after', NULL
                  )) ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL AND b.http_status IS DISTINCT FROM a.http_status
                  THEN jsonb_build_array(jsonb_build_object(
                    'code', 'HTTP_STATUS_CHANGED', 'before', b.http_status, 'after', a.http_status
                  )) ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL AND b.final_url IS DISTINCT FROM a.final_url
                  THEN jsonb_build_array(jsonb_build_object(
                    'code', 'REDIRECT_TARGET_CHANGED', 'before', b.final_url, 'after', a.final_url
                  )) ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL
                    AND b.is_indexable IS DISTINCT FROM a.is_indexable
                  THEN jsonb_build_array(jsonb_build_object(
                    'code', 'INDEXABILITY_CHANGED',
                    'before', b.is_indexable, 'after', a.is_indexable
                  )) ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL AND b.title IS DISTINCT FROM a.title
                  THEN jsonb_build_array(jsonb_build_object(
                    'code', 'TITLE_CHANGED', 'before', b.title, 'after', a.title
                  )) ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL
                    AND b.description IS DISTINCT FROM a.description
                  THEN jsonb_build_array(jsonb_build_object(
                    'code', 'DESCRIPTION_CHANGED',
                    'before', b.description, 'after', a.description
                  )) ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL AND b.h1 IS DISTINCT FROM a.h1
                  THEN jsonb_build_array(jsonb_build_object(
                    'code', 'H1_CHANGED', 'before', b.h1, 'after', a.h1
                  )) ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL
                    AND b.canonical_url IS DISTINCT FROM a.canonical_url
                  THEN jsonb_build_array(jsonb_build_object(
                    'code', 'CANONICAL_CHANGED',
                    'before', b.canonical_url, 'after', a.canonical_url
                  )) ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL
                    AND (
                      b.robots_allowed IS DISTINCT FROM a.robots_allowed
                      OR b.meta_robots IS DISTINCT FROM a.meta_robots
                      OR b.x_robots_tag IS DISTINCT FROM a.x_robots_tag
                    )
                  THEN jsonb_build_array(jsonb_build_object(
                    'code', 'ROBOTS_CHANGED',
                    'before', jsonb_build_array(
                      'robotsAllowed=' || COALESCE(b.robots_allowed::text, 'unknown'),
                      'metaRobots=' || b.meta_robots::text,
                      'xRobotsTag=' || b.x_robots_tag::text
                    ),
                    'after', jsonb_build_array(
                      'robotsAllowed=' || COALESCE(a.robots_allowed::text, 'unknown'),
                      'metaRobots=' || a.meta_robots::text,
                      'xRobotsTag=' || a.x_robots_tag::text
                    )
                  )) ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL
                    AND b.content_hash IS DISTINCT FROM a.content_hash
                  THEN jsonb_build_array(jsonb_build_object(
                    'code', 'CONTENT_CHANGED',
                    'before', b.content_hash, 'after', a.content_hash
                  )) ELSE '[]'::jsonb END
                || CASE WHEN b.id IS NOT NULL AND a.id IS NOT NULL
                    AND a.fetch_error_code IS NULL AND b.seo_hash IS DISTINCT FROM a.seo_hash
                  THEN jsonb_build_array(jsonb_build_object(
                    'code', 'SEO_CHANGED', 'before', b.seo_hash, 'after', a.seo_hash
                  )) ELSE '[]'::jsonb END
              ) AS changes
            FROM current_snapshots a
            FULL OUTER JOIN baseline_snapshots b ON b.page_id = a.page_id
          )
          INSERT INTO crawl_run_changes (
            crawl_run_id,
            baseline_crawl_run_id,
            workspace_id,
            site_id,
            page_id,
            codes,
            changes,
            before_snapshot_id,
            after_snapshot_id
          )
          SELECT
            ${crawlRunId}::uuid,
            ${baseline.id}::uuid,
            ${workspaceId}::uuid,
            ${siteId}::uuid,
            page_id,
            codes,
            changes,
            before_snapshot_id,
            after_snapshot_id
          FROM paired
          WHERE codes <> '[]'::jsonb
          ON CONFLICT (crawl_run_id, page_id) DO NOTHING
        `;
      }

      const aggregateRows = await transaction.$queryRaw<
        {
          knownPages: number;
          indexablePages: number;
          http2xx: number;
          http3xx: number;
          http4xx: number;
          http5xx: number;
          fetchErrors: number;
          noindexPages: number;
          robotsBlockedPages: number;
          canonicalToOtherPages: number;
        }[]
      >`
        SELECT
          count(*)::integer AS "knownPages",
          count(*) FILTER (WHERE s.is_indexable = true)::integer AS "indexablePages",
          count(*) FILTER (WHERE s.http_status BETWEEN 200 AND 299)::integer AS "http2xx",
          count(*) FILTER (WHERE s.http_status BETWEEN 300 AND 399)::integer AS "http3xx",
          count(*) FILTER (WHERE s.http_status BETWEEN 400 AND 499)::integer AS "http4xx",
          count(*) FILTER (WHERE s.http_status BETWEEN 500 AND 599)::integer AS "http5xx",
          count(*) FILTER (WHERE s.has_fetch_error)::integer AS "fetchErrors",
          count(*) FILTER (WHERE s.has_noindex)::integer AS "noindexPages",
          count(*) FILTER (WHERE s.robots_allowed = false)::integer AS "robotsBlockedPages",
          count(*) FILTER (WHERE s.canonical_to_other)::integer AS "canonicalToOtherPages"
        FROM pages p
        LEFT JOIN page_audit_states s
          ON s.page_id = p.id
         AND s.workspace_id = p.workspace_id
         AND s.site_id = p.site_id
        WHERE p.workspace_id = ${workspaceId}::uuid
          AND p.site_id = ${siteId}::uuid
          AND p.removed_at IS NULL
      `;
      const changeRows = await transaction.$queryRaw<
        { addedPages: number; removedPages: number; changedPages: number }[]
      >`
        SELECT
          count(*) FILTER (WHERE codes @> '["ADDED"]'::jsonb)::integer AS "addedPages",
          count(*) FILTER (WHERE codes @> '["REMOVED"]'::jsonb)::integer AS "removedPages",
          count(*) FILTER (
            WHERE NOT (codes <@ '["ADDED", "REMOVED"]'::jsonb)
          )::integer AS "changedPages"
        FROM crawl_run_changes
        WHERE crawl_run_id = ${crawlRunId}::uuid
          AND workspace_id = ${workspaceId}::uuid
          AND site_id = ${siteId}::uuid
      `;
      const aggregates = aggregateRows[0];
      const changes = changeRows[0];
      if (aggregates === undefined || changes === undefined) {
        throw new Error('Audit aggregation did not return a row');
      }
      await transaction.crawlRunSummary.create({
        data: {
          crawlRunId,
          workspaceId,
          siteId,
          baselineCrawlRunId: baseline?.id ?? null,
          comparisonState: comparisonState(baseline !== null, removalSafe),
          removalsSuppressed: !removalSafe,
          coverageIssues: finalCoverageIssues,
          ...aggregates,
          ...changes,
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
    return this.database.client.$queryRaw<{ id: string; workspaceId: string; siteId: string }[]>`
      SELECT
        cr.id,
        cr.workspace_id AS "workspaceId",
        cr.site_id AS "siteId"
      FROM crawl_runs cr
      LEFT JOIN crawl_run_summaries s ON s.crawl_run_id = cr.id
      WHERE (
        (cr.status = 'RUNNING' AND cr.robots_fetched_at IS NOT NULL)
        OR cr.status = 'CANCELLING'
        OR (cr.status = 'COMPLETED' AND s.crawl_run_id IS NULL)
      )
      ORDER BY cr.created_at ASC, cr.id ASC
      LIMIT 100
    `;
  }
}
