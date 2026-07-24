import { Inject, Injectable } from '@nestjs/common';
import type {
  CreateSiteRequest,
  SiteListQuery,
  UpdateSiteRequest,
  UpdateSiteSettingsRequest,
} from '@smart-seo/contracts';

import { DatabaseService } from '../database/database.service.js';
import type { DecodedCursor } from '../common/cursor-pagination.js';
import type { NormalizedSiteUrl } from './site-url.service.js';

@Injectable()
export class SitesRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  create(
    workspaceId: string,
    projectId: string,
    input: CreateSiteRequest,
    normalized: NormalizedSiteUrl,
  ) {
    return this.database.client.$transaction(async (transaction) => {
      const site = await transaction.site.create({
        data: {
          workspaceId,
          projectId,
          name: input.name,
          baseUrl: normalized.baseUrl,
          normalizedHost: normalized.normalizedHost,
          defaultScheme: normalized.defaultScheme,
        },
      });
      await transaction.siteSettings.create({
        data: {
          siteId: site.id,
          workspaceId,
          allowedHosts: [normalized.normalizedHost],
        },
      });
      return site;
    });
  }

  list(workspaceId: string, projectId: string, query: SiteListQuery, cursor: DecodedCursor | null) {
    const orderBy =
      query.sort === 'name'
        ? { name: query.order }
        : query.sort === 'updatedAt'
          ? { updatedAt: query.order }
          : { createdAt: query.order };
    const direction = query.order === 'asc' ? 'gt' : 'lt';
    const cursorWhere =
      cursor === null
        ? {}
        : query.sort === 'name'
          ? {
              OR: [
                { name: { [direction]: cursor.key } },
                { name: cursor.key, id: { [direction]: cursor.id } },
              ],
            }
          : query.sort === 'updatedAt'
            ? {
                OR: [
                  { updatedAt: { [direction]: new Date(cursor.key) } },
                  { updatedAt: new Date(cursor.key), id: { [direction]: cursor.id } },
                ],
              }
            : {
                OR: [
                  { createdAt: { [direction]: new Date(cursor.key) } },
                  { createdAt: new Date(cursor.key), id: { [direction]: cursor.id } },
                ],
              };
    return this.database.client.site.findMany({
      where: { workspaceId, projectId, deletedAt: null, ...cursorWhere },
      orderBy: [orderBy, { id: query.order }],
      take: query.limit + 1,
    });
  }

  findAccessible(siteId: string, userId: string) {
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
      include: {
        settings: true,
        workspace: {
          select: {
            timezone: true,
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

  update(
    siteId: string,
    workspaceId: string,
    input: UpdateSiteRequest,
    normalized: NormalizedSiteUrl | null,
  ) {
    return this.database.client.site.update({
      where: { id_workspaceId: { id: siteId, workspaceId } },
      data: {
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.status === undefined ? {} : { status: input.status }),
        ...(normalized === null
          ? {}
          : {
              baseUrl: normalized.baseUrl,
              normalizedHost: normalized.normalizedHost,
              defaultScheme: normalized.defaultScheme,
            }),
      },
    });
  }

  updateSettings(siteId: string, workspaceId: string, input: UpdateSiteSettingsRequest) {
    return this.database.client.$transaction(async (transaction) => {
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${siteId}, 1))`;
      const current = await transaction.siteSettings.findFirstOrThrow({
        where: { siteId, workspaceId },
      });
      const scheduleChanged =
        (input.crawlEnabled !== undefined && input.crawlEnabled !== current.crawlEnabled) ||
        (input.scheduleCron !== undefined && input.scheduleCron !== current.scheduleCron);
      return transaction.siteSettings.update({
        data: {
          ...(input.crawlEnabled === undefined ? {} : { crawlEnabled: input.crawlEnabled }),
          ...(input.scheduleCron === undefined ? {} : { scheduleCron: input.scheduleCron }),
          ...(input.maxPages === undefined ? {} : { maxPages: input.maxPages }),
          ...(input.maxDepth === undefined ? {} : { maxDepth: input.maxDepth }),
          ...(input.requestsPerSecond === undefined
            ? {}
            : { requestsPerSecond: input.requestsPerSecond }),
          ...(input.concurrency === undefined ? {} : { concurrency: input.concurrency }),
          ...(input.requestTimeoutMs === undefined
            ? {}
            : { requestTimeoutMs: input.requestTimeoutMs }),
          ...(input.respectRobotsTxt === undefined
            ? {}
            : { respectRobotsTxt: input.respectRobotsTxt }),
          ...(input.followSubdomains === undefined
            ? {}
            : { followSubdomains: input.followSubdomains }),
          ...(input.allowedHosts === undefined ? {} : { allowedHosts: input.allowedHosts }),
          ...(input.excludedPathPatterns === undefined
            ? {}
            : { excludedPathPatterns: input.excludedPathPatterns }),
          ...(input.ignoredQueryParams === undefined
            ? {}
            : { ignoredQueryParams: input.ignoredQueryParams }),
          ...(input.userAgent === undefined ? {} : { userAgent: input.userAgent }),
          ...(scheduleChanged
            ? {
                scheduleRevision: { increment: 1 },
                scheduleRegisteredRevision: null,
                scheduleRegisteredAt: null,
                scheduleNextRunAt: null,
                scheduleErrorCode: null,
              }
            : {}),
        },
        where: { siteId, workspaceId },
      });
    });
  }

  dashboardRuns(workspaceId: string, siteId: string) {
    return this.database.client.$transaction(async (transaction) => {
      const [activeRun, lastRun, lastCompletedRun] = await Promise.all([
        transaction.crawlRun.findFirst({
          where: {
            workspaceId,
            siteId,
            status: { in: ['QUEUED', 'RUNNING', 'CANCELLING'] },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        }),
        transaction.crawlRun.findFirst({
          where: { workspaceId, siteId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        }),
        transaction.crawlRun.findFirst({
          where: { workspaceId, siteId, status: 'COMPLETED' },
          orderBy: [{ finishedAt: 'desc' }, { id: 'desc' }],
        }),
      ]);
      const summary =
        lastCompletedRun === null
          ? null
          : await transaction.crawlRunSummary.findFirst({
              where: {
                crawlRunId: lastCompletedRun.id,
                workspaceId,
                siteId,
              },
            });
      return { activeRun, lastRun, lastCompletedRun, summary };
    });
  }
}
