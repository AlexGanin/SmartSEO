import { Inject, Injectable } from '@nestjs/common';
import type { CrawlRunListQuery } from '@smart-seo/contracts';

import type { decodeSimpleCursor } from '../common/simple-cursor.js';
import { DatabaseService } from '../database/database.service.js';

type SimpleCursor = NonNullable<ReturnType<typeof decodeSimpleCursor>>;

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

  list(workspaceId: string, siteId: string, query: CrawlRunListQuery, cursor: SimpleCursor | null) {
    return this.database.client.crawlRun.findMany({
      where: {
        workspaceId,
        siteId,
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
