import { Inject, Injectable } from '@nestjs/common';
import type { PageListQuery, PageSnapshotListQuery } from '@smart-seo/contracts';

import type { decodeSimpleCursor } from '../common/simple-cursor.js';
import { DatabaseService } from '../database/database.service.js';

type SimpleCursor = NonNullable<ReturnType<typeof decodeSimpleCursor>>;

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

  list(workspaceId: string, siteId: string, query: PageListQuery, cursor: SimpleCursor | null) {
    return this.database.client.page.findMany({
      where: {
        workspaceId,
        siteId,
        ...(cursor === null
          ? {}
          : {
              OR: [
                { lastDiscoveredAt: { lt: new Date(cursor.timestamp) } },
                {
                  lastDiscoveredAt: new Date(cursor.timestamp),
                  id: { lt: cursor.id },
                },
              ],
            }),
      },
      include: {
        snapshots: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
        },
      },
      orderBy: [{ lastDiscoveredAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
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
      include: {
        snapshots: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
        },
      },
    });
  }

  listSnapshots(
    workspaceId: string,
    siteId: string,
    pageId: string,
    query: PageSnapshotListQuery,
    cursor: SimpleCursor | null,
  ) {
    return this.database.client.pageSnapshot.findMany({
      where: {
        workspaceId,
        siteId,
        pageId,
        ...(cursor === null
          ? {}
          : {
              OR: [
                { createdAt: { lt: new Date(cursor.timestamp) } },
                { createdAt: new Date(cursor.timestamp), id: { lt: cursor.id } },
              ],
            }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
  }
}
