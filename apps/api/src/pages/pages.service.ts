import { Inject, Injectable } from '@nestjs/common';
import {
  crawlRunChangeCodeSchema,
  indexabilityReasonSchema,
  type CrawlRunChangeCode,
  type IndexabilityReason,
  type PageAuditConnection,
  type PageAuditListItem,
  type PageAuditListQuery,
  type PageDetailView,
  type PageSnapshotHistoryConnection,
  type PageSnapshotHistoryItem,
  type PageSnapshotListQuery,
  type PageSnapshotView,
} from '@smart-seo/contracts';

import {
  cursorQueryBinding,
  decodeAuditCursor,
  encodeAuditCursor,
  type AuditCursor,
} from '../common/audit-cursor.js';
import { DomainError } from '../common/domain-error.js';
import { PagesRepository, type PageAuditRow, type PageSnapshotRecord } from './pages.repository.js';

type PageRecord = NonNullable<Awaited<ReturnType<PagesRepository['findAccessible']>>>;
type RedirectHop = PageSnapshotView['redirectChain'][number];

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function indexabilityReasons(value: unknown): IndexabilityReason[] {
  return stringArray(value).flatMap((item) => {
    const parsed = indexabilityReasonSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

function changeCodes(value: unknown): CrawlRunChangeCode[] {
  return stringArray(value).flatMap((item) => {
    const parsed = crawlRunChangeCodeSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

function redirectArray(value: unknown): RedirectHop[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    if (
      typeof item !== 'object' ||
      item === null ||
      !('status' in item) ||
      typeof item.status !== 'number' ||
      !('url' in item) ||
      typeof item.url !== 'string'
    ) {
      return [];
    }
    return [{ status: item.status, url: item.url }];
  });
}

function toSnapshotView(snapshot: PageSnapshotRecord): PageSnapshotView {
  return {
    id: snapshot.id,
    workspaceId: snapshot.workspaceId,
    siteId: snapshot.siteId,
    pageId: snapshot.pageId,
    crawlRunId: snapshot.crawlRunId,
    fetchedUrl: snapshot.fetchedUrl,
    finalUrl: snapshot.finalUrl,
    httpStatus: snapshot.httpStatus,
    contentType: snapshot.contentType,
    responseTimeMs: snapshot.responseTimeMs,
    sizeBytes: snapshot.sizeBytes,
    redirectChain: redirectArray(snapshot.redirectChain),
    title: snapshot.title,
    description: snapshot.description,
    h1: stringArray(snapshot.h1),
    canonicalUrl: snapshot.canonicalUrl,
    metaRobots: stringArray(snapshot.metaRobots),
    xRobotsTag: stringArray(snapshot.xRobotsTag),
    language: snapshot.language,
    wordCount: snapshot.wordCount,
    internalLinksCount: snapshot.internalLinksCount,
    externalLinksCount: snapshot.externalLinksCount,
    crawlDepth: snapshot.crawlDepth,
    discoverySource: snapshot.discoverySource,
    robotsAllowed: snapshot.robotsAllowed,
    isIndexable: snapshot.isIndexable,
    indexabilityReasons: indexabilityReasons(snapshot.indexabilityReasons),
    contentHash: snapshot.contentHash,
    seoHash: snapshot.seoHash,
    fetchErrorCode: snapshot.fetchErrorCode,
    fetchErrorMessage: snapshot.fetchErrorMessage,
    createdAt: snapshot.createdAt.toISOString(),
  };
}

function toHistoryItem(snapshot: PageSnapshotRecord): PageSnapshotHistoryItem {
  if (snapshot.runStatus === undefined || snapshot.runTrigger === undefined) {
    throw new Error('Snapshot history row is missing crawl run metadata');
  }
  return {
    ...toSnapshotView(snapshot),
    runStatus: snapshot.runStatus,
    runTrigger: snapshot.runTrigger,
  };
}

function statusGroup(status: number | null): PageAuditListItem['httpStatusGroup'] {
  if (status === null || status < 200 || status >= 600) {
    return null;
  }
  return `${Math.floor(status / 100)}xx` as PageAuditListItem['httpStatusGroup'];
}

function toAuditItem(row: PageAuditRow): PageAuditListItem {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    siteId: row.siteId,
    url: row.url,
    normalizedUrl: row.normalizedUrl,
    path: row.path,
    firstDiscoveredAt: row.firstDiscoveredAt.toISOString(),
    lastDiscoveredAt: row.lastDiscoveredAt.toISOString(),
    removedAt: row.removedAt?.toISOString() ?? null,
    latestSnapshotId: row.latestSnapshotId,
    latestCrawlRunId: row.latestCrawlRunId,
    httpStatus: row.httpStatus,
    httpStatusGroup: statusGroup(row.httpStatus),
    title: row.title,
    isIndexable: row.isIndexable,
    indexabilityReasons: indexabilityReasons(row.indexabilityReasons),
    discoverySource: row.discoverySource,
    canonicalUrl: row.canonicalUrl,
    canonicalToOther: row.canonicalToOther,
    robotsAllowed: row.robotsAllowed,
    hasNoindex: row.hasNoindex,
    hasFetchError: row.hasFetchError,
    fetchErrorCode: row.fetchErrorCode,
    lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
  };
}

function pageQueryBinding(query: PageAuditListQuery): string {
  return cursorQueryBinding({
    search: query.search ?? null,
    sort: query.sort,
    order: query.order,
    httpStatusGroup: query.httpStatusGroup ?? null,
    httpStatus: query.httpStatus ?? null,
    isIndexable: query.isIndexable ?? null,
    discoverySource: query.discoverySource ?? null,
    hasError: query.hasError ?? null,
    hasNoindex: query.hasNoindex ?? null,
    robotsAllowed: query.robotsAllowed ?? null,
    canonicalToOther: query.canonicalToOther ?? null,
  });
}

function validatePageCursor(
  cursor: AuditCursor | null,
  query: PageAuditListQuery,
): AuditCursor | null {
  if (cursor === null) {
    return null;
  }
  const valid =
    (query.sort === 'url' && typeof cursor.key === 'string') ||
    (query.sort === 'httpStatus' && (typeof cursor.key === 'number' || cursor.key === null)) ||
    ((query.sort === 'lastCheckedAt' || query.sort === 'firstDiscoveredAt') &&
      (typeof cursor.key === 'string' || cursor.key === null) &&
      (cursor.key === null ||
        (!Number.isNaN(Date.parse(cursor.key)) &&
          new Date(cursor.key).toISOString() === cursor.key)));
  if (!valid || (query.sort === 'firstDiscoveredAt' && cursor.key === null)) {
    throw new DomainError('CURSOR_INVALID', 'Cursor пагинации недействителен', 400);
  }
  return cursor;
}

function pageCursor(item: PageAuditListItem, query: PageAuditListQuery): AuditCursor {
  const key =
    query.sort === 'url'
      ? item.normalizedUrl
      : query.sort === 'httpStatus'
        ? item.httpStatus
        : query.sort === 'firstDiscoveredAt'
          ? item.firstDiscoveredAt
          : item.lastCheckedAt;
  return { key, keyIsNull: key === null, id: item.id };
}

@Injectable()
export class PagesService {
  constructor(@Inject(PagesRepository) private readonly pages: PagesRepository) {}

  async list(
    siteId: string,
    userId: string,
    query: PageAuditListQuery,
  ): Promise<PageAuditConnection> {
    const site = await this.requireAccessibleSite(siteId, userId);
    const binding = pageQueryBinding(query);
    const cursor = validatePageCursor(
      decodeAuditCursor(query.cursor, 'page-audit', binding),
      query,
    );
    const records = await this.pages.listAudit(site.workspaceId, site.id, query, cursor);
    const hasNextPage = records.length > query.limit;
    const items = records.slice(0, query.limit).map(toAuditItem);
    const last = items.at(-1);
    return {
      items,
      pageInfo: {
        hasNextPage,
        nextCursor:
          hasNextPage && last !== undefined
            ? encodeAuditCursor('page-audit', binding, pageCursor(last, query))
            : null,
      },
    };
  }

  async get(pageId: string, userId: string): Promise<PageDetailView> {
    const page = await this.requireAccessible(pageId, userId);
    const [latestAttempt, successful] = await Promise.all([
      this.pages.latestAttempt(page.workspaceId, page.siteId, page.id),
      this.pages.successfulSnapshots(page.workspaceId, page.siteId, page.id, 2),
    ]);
    const latestSuccessful = successful[0] ?? null;
    const previousSuccessful = successful[1] ?? null;
    const latestChange = await this.pages.latestChangeCodes(
      page.workspaceId,
      page.siteId,
      page.id,
      latestSuccessful?.id ?? null,
    );
    return {
      page: this.toPageIdentity(page),
      latestAttempt: latestAttempt === null ? null : toSnapshotView(latestAttempt),
      latestSuccessful: latestSuccessful === null ? null : toSnapshotView(latestSuccessful),
      previousSuccessful: previousSuccessful === null ? null : toSnapshotView(previousSuccessful),
      changeCodes: changeCodes(latestChange?.codes),
    };
  }

  async snapshots(
    pageId: string,
    userId: string,
    query: PageSnapshotListQuery,
  ): Promise<PageSnapshotHistoryConnection> {
    const page = await this.requireAccessible(pageId, userId);
    const binding = cursorQueryBinding({ pageId });
    const cursor = decodeAuditCursor(query.cursor, 'page-snapshot-history', binding);
    if (
      cursor !== null &&
      (typeof cursor.key !== 'string' ||
        Number.isNaN(Date.parse(cursor.key)) ||
        new Date(cursor.key).toISOString() !== cursor.key)
    ) {
      throw new DomainError('CURSOR_INVALID', 'Cursor пагинации недействителен', 400);
    }
    const records = await this.pages.listSnapshots(
      page.workspaceId,
      page.siteId,
      page.id,
      query,
      cursor,
    );
    const hasNextPage = records.length > query.limit;
    const items = records.slice(0, query.limit).map(toHistoryItem);
    const last = items.at(-1);
    return {
      items,
      pageInfo: {
        hasNextPage,
        nextCursor:
          hasNextPage && last !== undefined
            ? encodeAuditCursor('page-snapshot-history', binding, {
                key: last.createdAt,
                keyIsNull: false,
                id: last.id,
              })
            : null,
      },
    };
  }

  private toPageIdentity(page: PageRecord): PageDetailView['page'] {
    return {
      id: page.id,
      workspaceId: page.workspaceId,
      siteId: page.siteId,
      url: page.url,
      normalizedUrl: page.normalizedUrl,
      path: page.path,
      firstDiscoveredAt: page.firstDiscoveredAt.toISOString(),
      lastDiscoveredAt: page.lastDiscoveredAt.toISOString(),
      lastCheckedAt: page.lastCheckedAt?.toISOString() ?? null,
      removedAt: page.removedAt?.toISOString() ?? null,
    };
  }

  private async requireAccessibleSite(siteId: string, userId: string) {
    const site = await this.pages.findAccessibleSite(siteId, userId);
    if (site === null) {
      throw new DomainError('RESOURCE_NOT_FOUND', 'Ресурс не найден', 404);
    }
    return site;
  }

  private async requireAccessible(pageId: string, userId: string) {
    const page = await this.pages.findAccessible(pageId, userId);
    if (page === null) {
      throw new DomainError('RESOURCE_NOT_FOUND', 'Ресурс не найден', 404);
    }
    return page;
  }
}
