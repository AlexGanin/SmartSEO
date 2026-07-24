import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  Connection,
  CrawlRunAccepted,
  CrawlRunListQuery,
  CrawlRunView,
} from '@smart-seo/contracts';

import { DomainError } from '../common/domain-error.js';
import { decodeSimpleCursor, encodeSimpleCursor } from '../common/simple-cursor.js';
import { CrawlQueueService } from '../queue/queue.service.js';
import { RolePolicyService } from '../workspaces/role-policy.service.js';
import { CrawlRunsRepository } from './crawl-runs.repository.js';

type CrawlRunRecord = Awaited<ReturnType<CrawlRunsRepository['create']>>;

function isUniqueConstraint(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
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
    query: CrawlRunListQuery,
  ): Promise<Connection<CrawlRunView>> {
    const site = await this.requireAccessibleSite(siteId, userId);
    const cursor = decodeSimpleCursor(query.cursor, 'crawl-run');
    const records = await this.runs.list(site.workspaceId, site.id, query, cursor);
    const hasNextPage = records.length > query.limit;
    const items = records.slice(0, query.limit);
    const last = items.at(-1);
    return {
      items: items.map(toCrawlRunView),
      pageInfo: {
        hasNextPage,
        nextCursor:
          hasNextPage && last !== undefined
            ? encodeSimpleCursor('crawl-run', last.createdAt, last.id)
            : null,
      },
    };
  }

  async get(crawlRunId: string, userId: string): Promise<CrawlRunView> {
    return toCrawlRunView(await this.requireAccessible(crawlRunId, userId));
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
