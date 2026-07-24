import { Inject, Injectable } from '@nestjs/common';
import type { CrawlScheduleTickJob } from '@smart-seo/contracts';

import { WorkerDatabaseService } from '../database/database.service.js';

@Injectable()
export class ScheduleRepository {
  constructor(@Inject(WorkerDatabaseService) private readonly database: WorkerDatabaseService) {}

  targets() {
    return this.database.client.siteSettings.findMany({
      include: {
        site: {
          select: {
            status: true,
            deletedAt: true,
            project: { select: { deletedAt: true } },
          },
        },
        workspace: { select: { timezone: true, deletedAt: true } },
      },
      orderBy: [{ workspaceId: 'asc' }, { siteId: 'asc' }],
      take: 1_000,
    });
  }

  tickTarget(payload: CrawlScheduleTickJob) {
    return this.database.client.siteSettings.findFirst({
      where: {
        siteId: payload.siteId,
        workspaceId: payload.workspaceId,
        scheduleRevision: payload.scheduleRevision,
        crawlEnabled: true,
        scheduleCron: { not: null },
        site: {
          status: 'ACTIVE',
          deletedAt: null,
          project: { deletedAt: null },
        },
        workspace: { deletedAt: null },
      },
      include: { workspace: { select: { timezone: true } } },
    });
  }

  async markRegistered(
    workspaceId: string,
    siteId: string,
    revision: number,
    nextRunAt: Date | null,
  ): Promise<void> {
    await this.database.client.siteSettings.updateMany({
      where: { workspaceId, siteId, scheduleRevision: revision },
      data: {
        scheduleRegisteredRevision: revision,
        scheduleRegisteredAt: new Date(),
        scheduleNextRunAt: nextRunAt,
        scheduleErrorCode: null,
      },
    });
  }

  async markDisabled(workspaceId: string, siteId: string, revision: number): Promise<void> {
    await this.database.client.siteSettings.updateMany({
      where: { workspaceId, siteId, scheduleRevision: revision },
      data: {
        scheduleRegisteredRevision: null,
        scheduleRegisteredAt: null,
        scheduleNextRunAt: null,
        scheduleErrorCode: null,
      },
    });
  }

  async markError(
    workspaceId: string,
    siteId: string,
    revision: number,
    errorCode: string,
  ): Promise<void> {
    await this.database.client.siteSettings.updateMany({
      where: { workspaceId, siteId, scheduleRevision: revision },
      data: {
        scheduleRegisteredRevision: null,
        scheduleRegisteredAt: null,
        scheduleNextRunAt: null,
        scheduleErrorCode: errorCode,
      },
    });
  }

  async claimScheduledRun(
    payload: CrawlScheduleTickJob,
    scheduleTickId: string,
    scheduledFor: Date,
  ) {
    return this.database.client.$transaction(async (transaction) => {
      await transaction.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended(${payload.siteId}, 3))
      `;
      const settings = await transaction.siteSettings.findFirst({
        where: {
          siteId: payload.siteId,
          workspaceId: payload.workspaceId,
          scheduleRevision: payload.scheduleRevision,
          crawlEnabled: true,
          scheduleCron: { not: null },
          site: {
            status: 'ACTIVE',
            deletedAt: null,
            project: { deletedAt: null },
          },
          workspace: { deletedAt: null },
        },
        include: {
          site: { select: { id: true } },
          workspace: { select: { timezone: true } },
        },
      });
      if (settings === null) {
        return null;
      }
      const existingTick = await transaction.crawlRun.findUnique({
        where: { scheduleTickId },
      });
      if (existingTick !== null) {
        return existingTick;
      }
      const active = await transaction.crawlRun.findFirst({
        where: {
          workspaceId: payload.workspaceId,
          siteId: payload.siteId,
          status: { in: ['QUEUED', 'RUNNING', 'CANCELLING'] },
        },
        select: { id: true },
      });
      if (active !== null) {
        return null;
      }
      return transaction.crawlRun.create({
        data: {
          workspaceId: payload.workspaceId,
          siteId: payload.siteId,
          trigger: 'SCHEDULED',
          scheduledFor,
          scheduleRevision: payload.scheduleRevision,
          scheduleTickId,
        },
      });
    });
  }
}
