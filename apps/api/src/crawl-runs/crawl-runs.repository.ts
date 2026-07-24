import { Inject, Injectable } from '@nestjs/common';
import type {
  CrawlComparisonState,
  CrawlRunChangeCode,
  CrawlRunChangesQuery,
  CrawlRunHistoryListQuery,
  CrawlRunStatus,
  CrawlRunTrigger,
} from '@smart-seo/contracts';

import type { AuditCursor } from '../common/audit-cursor.js';
import { DatabaseService } from '../database/database.service.js';

export interface CrawlRunHistoryRow {
  id: string;
  workspaceId: string;
  siteId: string;
  trigger: CrawlRunTrigger;
  status: CrawlRunStatus;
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
  durationMs: number | null;
  comparisonState: CrawlComparisonState | null;
  baselineCrawlRunId: string | null;
  removalsSuppressed: boolean | null;
  addedPages: number | null;
  removedPages: number | null;
  changedPages: number | null;
}

export interface CrawlRunChangeRow {
  id: string;
  pageId: string;
  url: string;
  codes: unknown;
  changes: unknown;
  beforeSnapshotId: string | null;
  afterSnapshotId: string | null;
  createdAt: Date;
}

export interface DiagnosticRow {
  code: string;
  count: number;
}

@Injectable()
export class CrawlRunsRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  findAccessibleSite(siteId: string, userId: string) {
    return this.database.client.site.findFirst({
      where: {
        id: siteId,
        status: 'ACTIVE',
        deletedAt: null,
        project: { deletedAt: null },
        workspace: {
          deletedAt: null,
          members: { some: { userId, user: { deletedAt: null } } },
        },
      },
      include: {
        settings: true,
        workspace: {
          select: {
            members: {
              where: { userId },
              select: { role: true },
              take: 1,
            },
          },
        },
      },
    });
  }

  create(workspaceId: string, siteId: string) {
    return this.database.client.crawlRun.create({
      data: { workspaceId, siteId, trigger: 'MANUAL' },
    });
  }

  findActive(siteId: string, workspaceId: string) {
    return this.database.client.crawlRun.findFirst({
      where: {
        workspaceId,
        siteId,
        status: { in: ['QUEUED', 'RUNNING', 'CANCELLING'] },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  listHistory(
    workspaceId: string,
    siteId: string,
    query: CrawlRunHistoryListQuery,
    cursor: AuditCursor | null,
  ): Promise<CrawlRunHistoryRow[]> {
    const cursorText = typeof cursor?.key === 'string' ? cursor.key : null;
    const cursorDate = cursorText === null ? null : new Date(cursorText);
    const cursorNumber = typeof cursor?.key === 'number' ? cursor.key : null;
    const cursorId = cursor?.id ?? null;
    const cursorIsNull = cursor?.keyIsNull ?? false;
    const hasCursor = cursor !== null;
    const ascending = query.order === 'asc';
    const sortCreated = query.sort === 'createdAt';
    const sortStarted = query.sort === 'startedAt';
    const sortFinished = query.sort === 'finishedAt';
    const sortDuration = query.sort === 'duration';
    const status = query.status ?? null;
    const trigger = query.trigger ?? null;

    return this.database.client.$queryRaw<CrawlRunHistoryRow[]>`
      SELECT
        cr.id,
        cr.workspace_id AS "workspaceId",
        cr.site_id AS "siteId",
        cr.trigger,
        cr.status,
        cr.started_at AS "startedAt",
        cr.finished_at AS "finishedAt",
        cr.discovered_count AS "discoveredCount",
        cr.queued_count AS "queuedCount",
        cr.processed_count AS "processedCount",
        cr.success_count AS "successCount",
        cr.error_count AS "errorCount",
        cr.skipped_count AS "skippedCount",
        cr.limit_reached AS "limitReached",
        cr.error_code AS "errorCode",
        cr.error_message AS "errorMessage",
        cr.created_at AS "createdAt",
        CASE
          WHEN cr.started_at IS NULL OR cr.finished_at IS NULL THEN NULL
          ELSE floor(extract(epoch FROM (cr.finished_at - cr.started_at)) * 1000)::double precision
        END AS "durationMs",
        s.comparison_state AS "comparisonState",
        s.baseline_crawl_run_id AS "baselineCrawlRunId",
        s.removals_suppressed AS "removalsSuppressed",
        s.added_pages AS "addedPages",
        s.removed_pages AS "removedPages",
        s.changed_pages AS "changedPages"
      FROM crawl_runs cr
      LEFT JOIN crawl_run_summaries s
        ON s.crawl_run_id = cr.id
       AND s.workspace_id = cr.workspace_id
       AND s.site_id = cr.site_id
      WHERE cr.workspace_id = ${workspaceId}::uuid
        AND cr.site_id = ${siteId}::uuid
        AND (${status}::text IS NULL OR cr.status::text = ${status}::text)
        AND (${trigger}::text IS NULL OR cr.trigger::text = ${trigger}::text)
        AND (
          NOT ${hasCursor}
          OR (
            ${sortCreated}
            AND (
              (${ascending} AND (
                cr.created_at > ${cursorDate}::timestamptz
                OR (cr.created_at = ${cursorDate}::timestamptz AND cr.id > ${cursorId}::uuid)
              ))
              OR (NOT ${ascending} AND (
                cr.created_at < ${cursorDate}::timestamptz
                OR (cr.created_at = ${cursorDate}::timestamptz AND cr.id < ${cursorId}::uuid)
              ))
            )
          )
          OR (
            ${sortStarted}
            AND (
              (${cursorIsNull} AND cr.started_at IS NULL AND (
                (${ascending} AND cr.id > ${cursorId}::uuid)
                OR (NOT ${ascending} AND cr.id < ${cursorId}::uuid)
              ))
              OR (NOT ${cursorIsNull} AND (
                cr.started_at IS NULL
                OR (${ascending} AND (
                  cr.started_at > ${cursorDate}::timestamptz
                  OR (cr.started_at = ${cursorDate}::timestamptz AND cr.id > ${cursorId}::uuid)
                ))
                OR (NOT ${ascending} AND (
                  cr.started_at < ${cursorDate}::timestamptz
                  OR (cr.started_at = ${cursorDate}::timestamptz AND cr.id < ${cursorId}::uuid)
                ))
              ))
            )
          )
          OR (
            ${sortFinished}
            AND (
              (${cursorIsNull} AND cr.finished_at IS NULL AND (
                (${ascending} AND cr.id > ${cursorId}::uuid)
                OR (NOT ${ascending} AND cr.id < ${cursorId}::uuid)
              ))
              OR (NOT ${cursorIsNull} AND (
                cr.finished_at IS NULL
                OR (${ascending} AND (
                  cr.finished_at > ${cursorDate}::timestamptz
                  OR (cr.finished_at = ${cursorDate}::timestamptz AND cr.id > ${cursorId}::uuid)
                ))
                OR (NOT ${ascending} AND (
                  cr.finished_at < ${cursorDate}::timestamptz
                  OR (cr.finished_at = ${cursorDate}::timestamptz AND cr.id < ${cursorId}::uuid)
                ))
              ))
            )
          )
          OR (
            ${sortDuration}
            AND (
              (${cursorIsNull} AND (cr.started_at IS NULL OR cr.finished_at IS NULL) AND (
                (${ascending} AND cr.id > ${cursorId}::uuid)
                OR (NOT ${ascending} AND cr.id < ${cursorId}::uuid)
              ))
              OR (NOT ${cursorIsNull} AND (
                cr.started_at IS NULL
                OR cr.finished_at IS NULL
                OR (${ascending} AND (
                  floor(extract(epoch FROM (cr.finished_at - cr.started_at)) * 1000)
                    > ${cursorNumber}::double precision
                  OR (
                    floor(extract(epoch FROM (cr.finished_at - cr.started_at)) * 1000)
                      = ${cursorNumber}::double precision
                    AND cr.id > ${cursorId}::uuid
                  )
                ))
                OR (NOT ${ascending} AND (
                  floor(extract(epoch FROM (cr.finished_at - cr.started_at)) * 1000)
                    < ${cursorNumber}::double precision
                  OR (
                    floor(extract(epoch FROM (cr.finished_at - cr.started_at)) * 1000)
                      = ${cursorNumber}::double precision
                    AND cr.id < ${cursorId}::uuid
                  )
                ))
              ))
            )
          )
        )
      ORDER BY
        CASE WHEN ${sortStarted} THEN cr.started_at IS NULL END ASC,
        CASE WHEN ${sortFinished} THEN cr.finished_at IS NULL END ASC,
        CASE WHEN ${sortDuration} THEN cr.started_at IS NULL OR cr.finished_at IS NULL END ASC,
        CASE WHEN ${sortCreated} AND ${ascending} THEN cr.created_at END ASC,
        CASE WHEN ${sortCreated} AND NOT ${ascending} THEN cr.created_at END DESC,
        CASE WHEN ${sortStarted} AND ${ascending} THEN cr.started_at END ASC,
        CASE WHEN ${sortStarted} AND NOT ${ascending} THEN cr.started_at END DESC,
        CASE WHEN ${sortFinished} AND ${ascending} THEN cr.finished_at END ASC,
        CASE WHEN ${sortFinished} AND NOT ${ascending} THEN cr.finished_at END DESC,
        CASE WHEN ${sortDuration} AND ${ascending} THEN cr.finished_at - cr.started_at END ASC,
        CASE WHEN ${sortDuration} AND NOT ${ascending} THEN cr.finished_at - cr.started_at END DESC,
        CASE WHEN ${ascending} THEN cr.id END ASC,
        CASE WHEN NOT ${ascending} THEN cr.id END DESC
      LIMIT ${query.limit + 1}
    `;
  }

  findAccessible(crawlRunId: string, userId: string) {
    return this.database.client.crawlRun.findFirst({
      where: {
        id: crawlRunId,
        site: {
          deletedAt: null,
          project: { deletedAt: null },
          workspace: {
            deletedAt: null,
            members: { some: { userId, user: { deletedAt: null } } },
          },
        },
      },
      include: {
        site: {
          include: {
            workspace: {
              select: {
                members: {
                  where: { userId },
                  select: { role: true },
                  take: 1,
                },
              },
            },
          },
        },
      },
    });
  }

  findSummary(crawlRunId: string, workspaceId: string, siteId: string) {
    return this.database.client.crawlRunSummary.findFirst({
      where: { crawlRunId, workspaceId, siteId },
    });
  }

  diagnostics(
    crawlRunId: string,
    workspaceId: string,
    siteId: string,
    type: 'errors' | 'skips',
  ): Promise<DiagnosticRow[]> {
    if (type === 'errors') {
      return this.database.client.$queryRaw<DiagnosticRow[]>`
        SELECT error_code AS code, count(*)::integer AS count
        FROM crawl_frontier
        WHERE crawl_run_id = ${crawlRunId}::uuid
          AND workspace_id = ${workspaceId}::uuid
          AND site_id = ${siteId}::uuid
          AND status = 'FAILED'
          AND error_code IS NOT NULL
        GROUP BY error_code
        ORDER BY count(*) DESC, error_code ASC
        LIMIT 100
      `;
    }
    return this.database.client.$queryRaw<DiagnosticRow[]>`
      SELECT skip_reason AS code, count(*)::integer AS count
      FROM crawl_frontier
      WHERE crawl_run_id = ${crawlRunId}::uuid
        AND workspace_id = ${workspaceId}::uuid
        AND site_id = ${siteId}::uuid
        AND status = 'SKIPPED'
        AND skip_reason IS NOT NULL
      GROUP BY skip_reason
      ORDER BY count(*) DESC, skip_reason ASC
      LIMIT 100
    `;
  }

  listChanges(
    crawlRunId: string,
    workspaceId: string,
    siteId: string,
    query: CrawlRunChangesQuery,
    cursor: AuditCursor | null,
  ): Promise<CrawlRunChangeRow[]> {
    const cursorDate = typeof cursor?.key === 'string' ? new Date(cursor.key) : null;
    const cursorId = cursor?.id ?? null;
    const code: CrawlRunChangeCode | null = query.code ?? null;
    return this.database.client.$queryRaw<CrawlRunChangeRow[]>`
      SELECT
        c.id,
        c.page_id AS "pageId",
        p.url,
        c.codes,
        c.changes,
        c.before_snapshot_id AS "beforeSnapshotId",
        c.after_snapshot_id AS "afterSnapshotId",
        c.created_at AS "createdAt"
      FROM crawl_run_changes c
      INNER JOIN pages p
        ON p.id = c.page_id
       AND p.workspace_id = c.workspace_id
       AND p.site_id = c.site_id
      WHERE c.crawl_run_id = ${crawlRunId}::uuid
        AND c.workspace_id = ${workspaceId}::uuid
        AND c.site_id = ${siteId}::uuid
        AND (${code}::text IS NULL OR c.codes @> jsonb_build_array(${code}::text))
        AND (
          ${cursor === null}
          OR c.created_at > ${cursorDate}::timestamptz
          OR (c.created_at = ${cursorDate}::timestamptz AND c.id > ${cursorId}::uuid)
        )
      ORDER BY c.created_at ASC, c.id ASC
      LIMIT ${query.limit + 1}
    `;
  }

  async cancel(crawlRunId: string, workspaceId: string) {
    await this.database.client.crawlRun.updateMany({
      where: {
        id: crawlRunId,
        workspaceId,
        status: { in: ['QUEUED', 'RUNNING'] },
      },
      data: { status: 'CANCELLING' },
    });
    return this.database.client.crawlRun.findFirstOrThrow({
      where: { id: crawlRunId, workspaceId },
    });
  }
}
