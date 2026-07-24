import { Inject, Injectable } from '@nestjs/common';
import type {
  Connection,
  PageListQuery,
  PageSnapshotListQuery,
  PageSnapshotView,
  PageView,
  IndexabilityReason,
} from '@smart-seo/contracts';

import { DomainError } from '../common/domain-error.js';
import { decodeSimpleCursor, encodeSimpleCursor } from '../common/simple-cursor.js';
import { PagesRepository } from './pages.repository.js';

type PageRecord = NonNullable<Awaited<ReturnType<PagesRepository['findAccessible']>>>;
type SnapshotRecord = Awaited<ReturnType<PagesRepository['listSnapshots']>>[number];
type RedirectHop = PageSnapshotView['redirectChain'][number];

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function redirectArray(value: unknown): RedirectHop[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(
    (item): item is RedirectHop =>
      typeof item === 'object' &&
      item !== null &&
      'status' in item &&
      typeof (item as { status?: unknown }).status === 'number' &&
      'url' in item &&
      typeof (item as { url?: unknown }).url === 'string',
  );
}

function toSnapshotView(snapshot: SnapshotRecord): PageSnapshotView {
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
    indexabilityReasons: stringArray(snapshot.indexabilityReasons) as IndexabilityReason[],
    contentHash: snapshot.contentHash,
    seoHash: snapshot.seoHash,
    fetchErrorCode: snapshot.fetchErrorCode,
    fetchErrorMessage: snapshot.fetchErrorMessage,
    createdAt: snapshot.createdAt.toISOString(),
  };
}

function toPageView(page: PageRecord): PageView {
  const latest = page.snapshots[0];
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
    latestSnapshot: latest === undefined ? null : toSnapshotView(latest),
  };
}

@Injectable()
export class PagesService {
  constructor(@Inject(PagesRepository) private readonly pages: PagesRepository) {}

  async list(siteId: string, userId: string, query: PageListQuery): Promise<Connection<PageView>> {
    const site = await this.requireAccessibleSite(siteId, userId);
    const cursor = decodeSimpleCursor(query.cursor, 'page');
    const records = await this.pages.list(site.workspaceId, site.id, query, cursor);
    const hasNextPage = records.length > query.limit;
    const items = records.slice(0, query.limit);
    const last = items.at(-1);
    return {
      items: items.map(toPageView),
      pageInfo: {
        hasNextPage,
        nextCursor:
          hasNextPage && last !== undefined
            ? encodeSimpleCursor('page', last.lastDiscoveredAt, last.id)
            : null,
      },
    };
  }

  async get(pageId: string, userId: string): Promise<PageView> {
    return toPageView(await this.requireAccessible(pageId, userId));
  }

  async snapshots(
    pageId: string,
    userId: string,
    query: PageSnapshotListQuery,
  ): Promise<Connection<PageSnapshotView>> {
    const page = await this.requireAccessible(pageId, userId);
    const cursor = decodeSimpleCursor(query.cursor, 'page-snapshot');
    const records = await this.pages.listSnapshots(
      page.workspaceId,
      page.siteId,
      page.id,
      query,
      cursor,
    );
    const hasNextPage = records.length > query.limit;
    const items = records.slice(0, query.limit);
    const last = items.at(-1);
    return {
      items: items.map(toSnapshotView),
      pageInfo: {
        hasNextPage,
        nextCursor:
          hasNextPage && last !== undefined
            ? encodeSimpleCursor('page-snapshot', last.createdAt, last.id)
            : null,
      },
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
