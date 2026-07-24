import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  crawlCoverageIssueSchema,
  crawlRunChangeCodeSchema,
  crawlRunChangeValueSchema,
  type CrawlCoverageIssue,
  type CrawlRunAccepted,
  type CrawlRunChangeCode,
  type CrawlRunChangesQuery,
  type CrawlRunChangesResponse,
  type CrawlRunChangeValue,
  type CrawlRunDetail,
  type CrawlRunHistoryConnection,
  type CrawlRunHistoryItem,
  type CrawlRunHistoryListQuery,
  type CrawlRunSummary,
  type CrawlRunView,
} from '@smart-seo/contracts';

import {
  cursorQueryBinding,
  decodeAuditCursor,
  encodeAuditCursor,
  type AuditCursor,
} from '../common/audit-cursor.js';
import { DomainError } from '../common/domain-error.js';
import { CrawlQueueService } from '../queue/queue.service.js';
import { RolePolicyService } from '../workspaces/role-policy.service.js';
import {
  CrawlRunsRepository,
  type CrawlRunChangeRow,
  type CrawlRunHistoryRow,
} from './crawl-runs.repository.js';

interface CrawlRunRecord {
  id: string;
  workspaceId: string;
  siteId: string;
  trigger: CrawlRunView['trigger'];
  status: CrawlRunView['status'];
  startedAt: Date | null;
  finishedAt: Date | null;
  discoveredCount: number;
  queuedCount: number;
  processedCount: number;
  successCount: number;
  errorCount: number;
  skippedCount: number;
  limitReached: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: Date;
}
type CrawlRunSummaryRecord = NonNullable<Awaited<ReturnType<CrawlRunsRepository['findSummary']>>>;

function isUniqueConstraint(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function coverageIssues(value: unknown): CrawlCoverageIssue[] {
  return stringArray(value).flatMap((item) => {
    const parsed = crawlCoverageIssueSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

function changeCodes(value: unknown): CrawlRunChangeCode[] {
  return stringArray(value).flatMap((item) => {
    const parsed = crawlRunChangeCodeSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

function changeValues(value: unknown): CrawlRunChangeValue[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    const parsed = crawlRunChangeValueSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

export function toCrawlRunView(run: CrawlRunRecord): CrawlRunView {
  return {
    id: run.id,
    workspaceId: run.workspaceId,
    siteId: run.siteId,
    trigger: run.trigger,
    status: run.status,
    startedAt: run.startedAt?.toISOString() ?? null,
    finishedAt: run.finishedAt?.toISOString() ?? null,
    discoveredCount: run.discoveredCount,
    queuedCount: run.queuedCount,
    processedCount: run.processedCount,
    successCount: run.successCount,
    errorCount: run.errorCount,
    skippedCount: run.skippedCount,
    limitReached: run.limitReached,
    errorCode: run.errorCode,
    errorMessage: run.errorMessage,
    createdAt: run.createdAt.toISOString(),
  };
}

function toSummary(summary: CrawlRunSummaryRecord): CrawlRunSummary {
  return {
    crawlRunId: summary.crawlRunId,
    baselineCrawlRunId: summary.baselineCrawlRunId,
    comparisonState: summary.comparisonState,
    removalsSuppressed: summary.removalsSuppressed,
    coverageIssues: coverageIssues(summary.coverageIssues),
    knownPages: summary.knownPages,
    indexablePages: summary.indexablePages,
    http2xx: summary.http2xx,
    http3xx: summary.http3xx,
    http4xx: summary.http4xx,
    http5xx: summary.http5xx,
    fetchErrors: summary.fetchErrors,
    noindexPages: summary.noindexPages,
    robotsBlockedPages: summary.robotsBlockedPages,
    canonicalToOtherPages: summary.canonicalToOtherPages,
    addedPages: summary.addedPages,
    removedPages: summary.removedPages,
    changedPages: summary.changedPages,
    createdAt: summary.createdAt.toISOString(),
  };
}

function toHistoryItem(row: CrawlRunHistoryRow): CrawlRunHistoryItem {
  return {
    ...toCrawlRunView(row),
    durationMs: row.durationMs,
    comparisonState: row.comparisonState,
    baselineCrawlRunId: row.baselineCrawlRunId,
    removalsSuppressed: row.removalsSuppressed ?? true,
    addedPages: row.addedPages ?? 0,
    removedPages: row.removedPages ?? 0,
    changedPages: row.changedPages ?? 0,
  };
}

function historyBinding(query: CrawlRunHistoryListQuery): string {
  return cursorQueryBinding({
    sort: query.sort,
    order: query.order,
    status: query.status ?? null,
    trigger: query.trigger ?? null,
  });
}

function validateHistoryCursor(
  cursor: AuditCursor | null,
  query: CrawlRunHistoryListQuery,
): AuditCursor | null {
  if (cursor === null) {
    return null;
  }
  const validDate =
    typeof cursor.key === 'string' &&
    !Number.isNaN(Date.parse(cursor.key)) &&
    new Date(cursor.key).toISOString() === cursor.key;
  const valid =
    (query.sort === 'duration' && (typeof cursor.key === 'number' || cursor.key === null)) ||
    (query.sort === 'createdAt' && validDate) ||
    ((query.sort === 'startedAt' || query.sort === 'finishedAt') &&
      (validDate || cursor.key === null));
  if (!valid) {
    throw new DomainError('CURSOR_INVALID', 'Cursor пагинации недействителен', 400);
  }
  return cursor;
}

function historyCursor(item: CrawlRunHistoryItem, query: CrawlRunHistoryListQuery): AuditCursor {
  const key =
    query.sort === 'duration'
      ? item.durationMs
      : query.sort === 'startedAt'
        ? item.startedAt
        : query.sort === 'finishedAt'
          ? item.finishedAt
          : item.createdAt;
  return { key, keyIsNull: key === null, id: item.id };
}

@Injectable()
export class CrawlRunsService {
  private readonly logger = new Logger(CrawlRunsService.name);

  constructor(
    @Inject(CrawlRunsRepository) private readonly runs: CrawlRunsRepository,
    @Inject(CrawlQueueService) private readonly queue: CrawlQueueService,
    @Inject(RolePolicyService) private readonly policy: RolePolicyService,
  ) {}

  async start(siteId: string, userId: string, requestId: string): Promise<CrawlRunAccepted> {
    const site = await this.requireAccessibleSite(siteId, userId);
    this.policy.assertWrite(this.roleOfSite(site));
    if (site.settings === null || !site.settings.crawlEnabled) {
      throw new DomainError('CRAWL_DISABLED', 'Сканирование сайта отключено', 409);
    }
    let run: CrawlRunRecord;
    let reused = false;
    try {
      run = await this.runs.create(site.workspaceId, site.id);
    } catch (error: unknown) {
      if (!isUniqueConstraint(error)) {
        throw error;
      }
      const active = await this.runs.findActive(site.id, site.workspaceId);
      if (active === null) {
        throw error;
      }
      run = active;
      reused = true;
    }
    try {
      await this.queue.enqueueOrchestration({
        version: 1,
        crawlRunId: run.id,
        workspaceId: run.workspaceId,
        siteId: run.siteId,
        requestId,
        idempotencyKey: `orchestration-${run.id}`,
      });
    } catch {
      this.logger.warn(`Crawl orchestration enqueue deferred requestId=${requestId}`);
    }
    return { crawlRunId: run.id, reused };
  }

  async list(
    siteId: string,
    userId: string,
    query: CrawlRunHistoryListQuery,
  ): Promise<CrawlRunHistoryConnection> {
    const site = await this.requireAccessibleSite(siteId, userId);
    const binding = historyBinding(query);
    const cursor = validateHistoryCursor(
      decodeAuditCursor(query.cursor, 'crawl-run-history', binding),
      query,
    );
    const records = await this.runs.listHistory(site.workspaceId, site.id, query, cursor);
    const hasNextPage = records.length > query.limit;
    const items = records.slice(0, query.limit).map(toHistoryItem);
    const last = items.at(-1);
    return {
      items,
      pageInfo: {
        hasNextPage,
        nextCursor:
          hasNextPage && last !== undefined
            ? encodeAuditCursor('crawl-run-history', binding, historyCursor(last, query))
            : null,
      },
    };
  }

  async get(crawlRunId: string, userId: string): Promise<CrawlRunDetail> {
    const run = await this.requireAccessible(crawlRunId, userId);
    const [summary, errors, skips] = await Promise.all([
      this.runs.findSummary(run.id, run.workspaceId, run.siteId),
      this.runs.diagnostics(run.id, run.workspaceId, run.siteId, 'errors'),
      this.runs.diagnostics(run.id, run.workspaceId, run.siteId, 'skips'),
    ]);
    const terminal = ['COMPLETED', 'FAILED', 'CANCELLED'].includes(run.status);
    const progressPercent =
      run.discoveredCount === 0
        ? terminal
          ? 100
          : 0
        : Math.min(100, (run.processedCount / run.discoveredCount) * 100);
    return {
      run: toCrawlRunView(run),
      durationMs:
        run.startedAt === null || run.finishedAt === null
          ? null
          : Math.max(0, run.finishedAt.getTime() - run.startedAt.getTime()),
      progressPercent,
      errors,
      skips,
      summary: summary === null ? null : toSummary(summary),
      comparisonAvailable:
        summary !== null &&
        summary.baselineCrawlRunId !== null &&
        summary.comparisonState !== 'NO_BASELINE',
      comparisonState: summary?.comparisonState ?? null,
      baselineCrawlRunId: summary?.baselineCrawlRunId ?? null,
    };
  }

  async changes(
    crawlRunId: string,
    userId: string,
    query: CrawlRunChangesQuery,
  ): Promise<CrawlRunChangesResponse> {
    const run = await this.requireAccessible(crawlRunId, userId);
    if (run.status !== 'COMPLETED' || !run.isFullCrawl) {
      throw new DomainError(
        'CRAWL_COMPARISON_UNAVAILABLE',
        'Сравнение доступно только для завершённого полного обхода',
        409,
      );
    }
    const summary = await this.runs.findSummary(run.id, run.workspaceId, run.siteId);
    if (summary === null) {
      throw new DomainError(
        'CRAWL_COMPARISON_PENDING',
        'Сравнение для этого обхода ещё не подготовлено',
        409,
      );
    }
    const binding = cursorQueryBinding({ crawlRunId, code: query.code ?? null });
    const cursor = decodeAuditCursor(query.cursor, 'crawl-run-change', binding);
    if (
      cursor !== null &&
      (typeof cursor.key !== 'string' ||
        Number.isNaN(Date.parse(cursor.key)) ||
        new Date(cursor.key).toISOString() !== cursor.key)
    ) {
      throw new DomainError('CURSOR_INVALID', 'Cursor пагинации недействителен', 400);
    }
    const records =
      summary.comparisonState === 'NO_BASELINE'
        ? []
        : await this.runs.listChanges(run.id, run.workspaceId, run.siteId, query, cursor);
    const hasNextPage = records.length > query.limit;
    const items = records.slice(0, query.limit).map((row) => this.toChange(row));
    const last = items.at(-1);
    return {
      state: summary.comparisonState,
      baselineCrawlRunId: summary.baselineCrawlRunId,
      removalsSuppressed: summary.removalsSuppressed,
      coverageIssues: coverageIssues(summary.coverageIssues),
      items,
      pageInfo: {
        hasNextPage,
        nextCursor:
          hasNextPage && last !== undefined
            ? encodeAuditCursor('crawl-run-change', binding, {
                key: last.createdAt,
                keyIsNull: false,
                id: last.id,
              })
            : null,
      },
    };
  }

  async cancel(crawlRunId: string, userId: string, requestId: string): Promise<CrawlRunView> {
    const accessible = await this.requireAccessible(crawlRunId, userId);
    this.policy.assertWrite(this.roleOfRun(accessible));
    const cancelled = await this.runs.cancel(crawlRunId, accessible.workspaceId);
    if (cancelled.status === 'CANCELLING') {
      try {
        await this.queue.enqueueFinalization({
          version: 1,
          crawlRunId: cancelled.id,
          workspaceId: cancelled.workspaceId,
          siteId: cancelled.siteId,
          requestId,
          idempotencyKey: `finalization-${cancelled.id}`,
        });
      } catch {
        this.logger.warn(`Crawl cancellation enqueue deferred requestId=${requestId}`);
      }
    }
    return toCrawlRunView(cancelled);
  }

  private toChange(row: CrawlRunChangeRow) {
    return {
      id: row.id,
      pageId: row.pageId,
      url: row.url,
      codes: changeCodes(row.codes),
      changes: changeValues(row.changes),
      beforeSnapshotId: row.beforeSnapshotId,
      afterSnapshotId: row.afterSnapshotId,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async requireAccessibleSite(siteId: string, userId: string) {
    const site = await this.runs.findAccessibleSite(siteId, userId);
    if (site === null) {
      throw new DomainError('RESOURCE_NOT_FOUND', 'Ресурс не найден', 404);
    }
    return site;
  }

  private async requireAccessible(crawlRunId: string, userId: string) {
    const run = await this.runs.findAccessible(crawlRunId, userId);
    if (run === null) {
      throw new DomainError('RESOURCE_NOT_FOUND', 'Ресурс не найден', 404);
    }
    return run;
  }

  private roleOfSite(
    site: NonNullable<Awaited<ReturnType<CrawlRunsRepository['findAccessibleSite']>>>,
  ) {
    const role = site.workspace.members[0]?.role;
    if (role === undefined) {
      throw new DomainError('RESOURCE_NOT_FOUND', 'Ресурс не найден', 404);
    }
    return role;
  }

  private roleOfRun(run: NonNullable<Awaited<ReturnType<CrawlRunsRepository['findAccessible']>>>) {
    const role = run.site.workspace.members[0]?.role;
    if (role === undefined) {
      throw new DomainError('RESOURCE_NOT_FOUND', 'Ресурс не найден', 404);
    }
    return role;
  }
}
