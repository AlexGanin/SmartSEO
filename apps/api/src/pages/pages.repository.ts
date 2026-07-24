import { Inject, Injectable } from '@nestjs/common';
import type {
  CrawlRunStatus,
  CrawlRunTrigger,
  PageAuditListQuery,
  PageSnapshotListQuery,
} from '@smart-seo/contracts';

import type { AuditCursor } from '../common/audit-cursor.js';
import { DatabaseService } from '../database/database.service.js';

export interface PageAuditRow {
  id: string;
  workspaceId: string;
  siteId: string;
  url: string;
  normalizedUrl: string;
  path: string;
  firstDiscoveredAt: Date;
  lastDiscoveredAt: Date;
  removedAt: Date | null;
  latestSnapshotId: string | null;
  latestCrawlRunId: string | null;
  httpStatus: number | null;
  title: string | null;
  isIndexable: boolean | null;
  indexabilityReasons: unknown;
  discoverySource: PageSnapshotRecord['discoverySource'] | null;
  canonicalUrl: string | null;
  canonicalToOther: boolean;
  robotsAllowed: boolean | null;
  hasNoindex: boolean;
  hasFetchError: boolean;
  fetchErrorCode: string | null;
  lastCheckedAt: Date | null;
}

export interface PageSnapshotRecord {
  id: string;
  workspaceId: string;
  siteId: string;
  pageId: string;
  crawlRunId: string;
  fetchedUrl: string;
  finalUrl: string;
  httpStatus: number | null;
  contentType: string | null;
  responseTimeMs: number | null;
  sizeBytes: number | null;
  redirectChain: unknown;
  title: string | null;
  description: string | null;
  h1: unknown;
  canonicalUrl: string | null;
  metaRobots: unknown;
  xRobotsTag: unknown;
  language: string | null;
  wordCount: number | null;
  internalLinksCount: number;
  externalLinksCount: number;
  crawlDepth: number;
  discoverySource: 'ROOT' | 'SITEMAP' | 'LINK' | 'REDIRECT' | 'MANUAL';
  robotsAllowed: boolean | null;
  isIndexable: boolean;
  indexabilityReasons: unknown;
  contentHash: string | null;
  seoHash: string | null;
  fetchErrorCode: string | null;
  fetchErrorMessage: string | null;
  createdAt: Date;
  runStatus?: CrawlRunStatus;
  runTrigger?: CrawlRunTrigger;
}

@Injectable()
export class PagesRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  findAccessibleSite(siteId: string, userId: string) {
    return this.database.client.site.findFirst({
      where: {
        id: siteId,
        deletedAt: null,
        project: { deletedAt: null },
        workspace: {
          deletedAt: null,
          members: { some: { userId, user: { deletedAt: null } } },
        },
      },
      select: { id: true, workspaceId: true },
    });
  }

  listAudit(
    workspaceId: string,
    siteId: string,
    query: PageAuditListQuery,
    cursor: AuditCursor | null,
  ): Promise<PageAuditRow[]> {
    const cursorText = typeof cursor?.key === 'string' ? cursor.key : null;
    const cursorNumber = typeof cursor?.key === 'number' ? cursor.key : null;
    const cursorDate =
      typeof cursor?.key === 'string' && query.sort !== 'url' ? new Date(cursor.key) : null;
    const cursorId = cursor?.id ?? null;
    const cursorIsNull = cursor?.keyIsNull ?? false;
    const hasCursor = cursor !== null;
    const ascending = query.order === 'asc';
    const search = query.search ?? null;
    const httpStatusGroup = query.httpStatusGroup ?? null;
    const httpStatus = query.httpStatus ?? null;
    const isIndexable = query.isIndexable ?? null;
    const discoverySource = query.discoverySource ?? null;
    const hasError = query.hasError ?? null;
    const hasNoindex = query.hasNoindex ?? null;
    const robotsAllowed = query.robotsAllowed ?? null;
    const canonicalToOther = query.canonicalToOther ?? null;
    const sortUrl = query.sort === 'url';
    const sortHttp = query.sort === 'httpStatus';
    const sortChecked = query.sort === 'lastCheckedAt';
    const sortFirst = query.sort === 'firstDiscoveredAt';

    return this.database.client.$queryRaw<PageAuditRow[]>`
      SELECT
        p.id,
        p.workspace_id AS "workspaceId",
        p.site_id AS "siteId",
        p.url,
        p.normalized_url AS "normalizedUrl",
        p.path,
        p.first_discovered_at AS "firstDiscoveredAt",
        p.last_discovered_at AS "lastDiscoveredAt",
        p.removed_at AS "removedAt",
        pas.latest_snapshot_id AS "latestSnapshotId",
        pas.latest_crawl_run_id AS "latestCrawlRunId",
        pas.http_status AS "httpStatus",
        pas.title,
        pas.is_indexable AS "isIndexable",
        pas.indexability_reasons AS "indexabilityReasons",
        pas.discovery_source AS "discoverySource",
        pas.canonical_url AS "canonicalUrl",
        COALESCE(pas.canonical_to_other, false) AS "canonicalToOther",
        pas.robots_allowed AS "robotsAllowed",
        COALESCE(pas.has_noindex, false) AS "hasNoindex",
        COALESCE(pas.has_fetch_error, false) AS "hasFetchError",
        pas.fetch_error_code AS "fetchErrorCode",
        pas.last_checked_at AS "lastCheckedAt"
      FROM pages p
      LEFT JOIN page_audit_states pas
        ON pas.page_id = p.id
       AND pas.workspace_id = p.workspace_id
       AND pas.site_id = p.site_id
      WHERE p.workspace_id = ${workspaceId}::uuid
        AND p.site_id = ${siteId}::uuid
        AND (${search}::text IS NULL OR p.normalized_url ILIKE '%' || ${search}::text || '%')
        AND (
          ${httpStatusGroup}::text IS NULL
          OR (${httpStatusGroup} = '2xx' AND pas.http_status BETWEEN 200 AND 299)
          OR (${httpStatusGroup} = '3xx' AND pas.http_status BETWEEN 300 AND 399)
          OR (${httpStatusGroup} = '4xx' AND pas.http_status BETWEEN 400 AND 499)
          OR (${httpStatusGroup} = '5xx' AND pas.http_status BETWEEN 500 AND 599)
        )
        AND (${httpStatus}::integer IS NULL OR pas.http_status = ${httpStatus}::integer)
        AND (${isIndexable}::boolean IS NULL OR pas.is_indexable = ${isIndexable}::boolean)
        AND (
          ${discoverySource}::text IS NULL
          OR pas.discovery_source::text = ${discoverySource}::text
        )
        AND (${hasError}::boolean IS NULL OR pas.has_fetch_error = ${hasError}::boolean)
        AND (${hasNoindex}::boolean IS NULL OR pas.has_noindex = ${hasNoindex}::boolean)
        AND (
          ${robotsAllowed}::boolean IS NULL
          OR pas.robots_allowed = ${robotsAllowed}::boolean
        )
        AND (
          ${canonicalToOther}::boolean IS NULL
          OR pas.canonical_to_other = ${canonicalToOther}::boolean
        )
        AND (
          NOT ${hasCursor}
          OR (
            ${sortUrl}
            AND (
              (${ascending} AND (
                p.normalized_url > ${cursorText}::text
                OR (p.normalized_url = ${cursorText}::text AND p.id > ${cursorId}::uuid)
              ))
              OR (NOT ${ascending} AND (
                p.normalized_url < ${cursorText}::text
                OR (p.normalized_url = ${cursorText}::text AND p.id < ${cursorId}::uuid)
              ))
            )
          )
          OR (
            ${sortFirst}
            AND (
              (${ascending} AND (
                p.first_discovered_at > ${cursorDate}::timestamptz
                OR (
                  p.first_discovered_at = ${cursorDate}::timestamptz
                  AND p.id > ${cursorId}::uuid
                )
              ))
              OR (NOT ${ascending} AND (
                p.first_discovered_at < ${cursorDate}::timestamptz
                OR (
                  p.first_discovered_at = ${cursorDate}::timestamptz
                  AND p.id < ${cursorId}::uuid
                )
              ))
            )
          )
          OR (
            ${sortHttp}
            AND (
              (${cursorIsNull} AND pas.http_status IS NULL AND (
                (${ascending} AND p.id > ${cursorId}::uuid)
                OR (NOT ${ascending} AND p.id < ${cursorId}::uuid)
              ))
              OR (NOT ${cursorIsNull} AND (
                pas.http_status IS NULL
                OR (${ascending} AND (
                  pas.http_status > ${cursorNumber}::integer
                  OR (pas.http_status = ${cursorNumber}::integer AND p.id > ${cursorId}::uuid)
                ))
                OR (NOT ${ascending} AND (
                  pas.http_status < ${cursorNumber}::integer
                  OR (pas.http_status = ${cursorNumber}::integer AND p.id < ${cursorId}::uuid)
                ))
              ))
            )
          )
          OR (
            ${sortChecked}
            AND (
              (${cursorIsNull} AND pas.last_checked_at IS NULL AND (
                (${ascending} AND p.id > ${cursorId}::uuid)
                OR (NOT ${ascending} AND p.id < ${cursorId}::uuid)
              ))
              OR (NOT ${cursorIsNull} AND (
                pas.last_checked_at IS NULL
                OR (${ascending} AND (
                  pas.last_checked_at > ${cursorDate}::timestamptz
                  OR (
                    pas.last_checked_at = ${cursorDate}::timestamptz
                    AND p.id > ${cursorId}::uuid
                  )
                ))
                OR (NOT ${ascending} AND (
                  pas.last_checked_at < ${cursorDate}::timestamptz
                  OR (
                    pas.last_checked_at = ${cursorDate}::timestamptz
                    AND p.id < ${cursorId}::uuid
                  )
                ))
              ))
            )
          )
        )
      ORDER BY
        CASE WHEN ${sortHttp} THEN pas.http_status IS NULL END ASC,
        CASE WHEN ${sortChecked} THEN pas.last_checked_at IS NULL END ASC,
        CASE WHEN ${sortUrl} AND ${ascending} THEN p.normalized_url END ASC,
        CASE WHEN ${sortUrl} AND NOT ${ascending} THEN p.normalized_url END DESC,
        CASE WHEN ${sortHttp} AND ${ascending} THEN pas.http_status END ASC,
        CASE WHEN ${sortHttp} AND NOT ${ascending} THEN pas.http_status END DESC,
        CASE WHEN ${sortChecked} AND ${ascending} THEN pas.last_checked_at END ASC,
        CASE WHEN ${sortChecked} AND NOT ${ascending} THEN pas.last_checked_at END DESC,
        CASE WHEN ${sortFirst} AND ${ascending} THEN p.first_discovered_at END ASC,
        CASE WHEN ${sortFirst} AND NOT ${ascending} THEN p.first_discovered_at END DESC,
        CASE WHEN ${ascending} THEN p.id END ASC,
        CASE WHEN NOT ${ascending} THEN p.id END DESC
      LIMIT ${query.limit + 1}
    `;
  }

  findAccessible(pageId: string, userId: string) {
    return this.database.client.page.findFirst({
      where: {
        id: pageId,
        site: {
          deletedAt: null,
          project: { deletedAt: null },
          workspace: {
            deletedAt: null,
            members: { some: { userId, user: { deletedAt: null } } },
          },
        },
      },
    });
  }

  latestAttempt(workspaceId: string, siteId: string, pageId: string) {
    return this.database.client.pageSnapshot.findFirst({
      where: { workspaceId, siteId, pageId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  successfulSnapshots(workspaceId: string, siteId: string, pageId: string, take: number) {
    return this.database.client.pageSnapshot.findMany({
      where: {
        workspaceId,
        siteId,
        pageId,
        fetchErrorCode: null,
        crawlRun: { status: 'COMPLETED' },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take,
    });
  }

  latestChangeCodes(
    workspaceId: string,
    siteId: string,
    pageId: string,
    afterSnapshotId: string | null,
  ) {
    if (afterSnapshotId === null) {
      return null;
    }
    return this.database.client.crawlRunChange.findFirst({
      where: { workspaceId, siteId, pageId, afterSnapshotId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { codes: true },
    });
  }

  listSnapshots(
    workspaceId: string,
    siteId: string,
    pageId: string,
    query: PageSnapshotListQuery,
    cursor: AuditCursor | null,
  ): Promise<PageSnapshotRecord[]> {
    const cursorDate = typeof cursor?.key === 'string' ? new Date(cursor.key) : null;
    const cursorId = cursor?.id ?? null;
    return this.database.client.$queryRaw<PageSnapshotRecord[]>`
      SELECT
        ps.id,
        ps.workspace_id AS "workspaceId",
        ps.site_id AS "siteId",
        ps.page_id AS "pageId",
        ps.crawl_run_id AS "crawlRunId",
        ps.fetched_url AS "fetchedUrl",
        ps.final_url AS "finalUrl",
        ps.http_status AS "httpStatus",
        ps.content_type AS "contentType",
        ps.response_time_ms AS "responseTimeMs",
        ps.size_bytes AS "sizeBytes",
        ps.redirect_chain AS "redirectChain",
        ps.title,
        ps.description,
        ps.h1,
        ps.canonical_url AS "canonicalUrl",
        ps.meta_robots AS "metaRobots",
        ps.x_robots_tag AS "xRobotsTag",
        ps.language,
        ps.word_count AS "wordCount",
        ps.internal_links_count AS "internalLinksCount",
        ps.external_links_count AS "externalLinksCount",
        ps.crawl_depth AS "crawlDepth",
        ps.discovery_source AS "discoverySource",
        ps.robots_allowed AS "robotsAllowed",
        ps.is_indexable AS "isIndexable",
        ps.indexability_reasons AS "indexabilityReasons",
        ps.content_hash AS "contentHash",
        ps.seo_hash AS "seoHash",
        ps.fetch_error_code AS "fetchErrorCode",
        ps.fetch_error_message AS "fetchErrorMessage",
        ps.created_at AS "createdAt",
        cr.status AS "runStatus",
        cr.trigger AS "runTrigger"
      FROM page_snapshots ps
      INNER JOIN crawl_runs cr
        ON cr.id = ps.crawl_run_id
       AND cr.workspace_id = ps.workspace_id
       AND cr.site_id = ps.site_id
      WHERE ps.workspace_id = ${workspaceId}::uuid
        AND ps.site_id = ${siteId}::uuid
        AND ps.page_id = ${pageId}::uuid
        AND (
          ${cursor === null}
          OR ps.created_at < ${cursorDate}::timestamptz
          OR (
            ps.created_at = ${cursorDate}::timestamptz
            AND ps.id < ${cursorId}::uuid
          )
        )
      ORDER BY ps.created_at DESC, ps.id DESC
      LIMIT ${query.limit + 1}
    `;
  }
}
