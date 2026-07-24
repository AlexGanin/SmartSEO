import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { WORKER_CONFIG, type WorkerConfig } from '../config/worker-config.js';
import { WorkerQueueService } from '../queue/queue.service.js';
import { CrawlRepository } from './crawl.repository.js';

@Injectable()
export class CrawlRecoveryService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(CrawlRecoveryService.name);
  private timer: ReturnType<typeof setInterval> | undefined;
  private running = false;

  constructor(
    @Inject(CrawlRepository) private readonly repository: CrawlRepository,
    @Inject(WorkerQueueService) private readonly queue: WorkerQueueService,
    @Inject(WORKER_CONFIG) private readonly config: WorkerConfig,
  ) {}

  onModuleInit(): void {
    void this.recover();
    this.timer = setInterval(() => void this.recover(), this.config.recoveryIntervalMs);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  async recover(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      await this.repository.recoverStale(new Date(Date.now() - this.config.staleProcessingMs));
      for (const run of await this.repository.queuedRuns()) {
        await this.queue.orchestration({
          version: 1,
          crawlRunId: run.id,
          workspaceId: run.workspaceId,
          siteId: run.siteId,
          requestId: randomUUID(),
          idempotencyKey: `orchestration-${run.id}`,
        });
      }
      for (const entry of await this.repository.discoveredFrontier()) {
        await this.repository.markQueued(
          entry.id,
          entry.crawlRunId,
          entry.workspaceId,
          entry.siteId,
        );
      }
      for (const entry of await this.repository.queuedFrontier()) {
        await this.queue.page({
          version: 1,
          crawlRunId: entry.crawlRunId,
          workspaceId: entry.workspaceId,
          siteId: entry.siteId,
          requestId: randomUUID(),
          frontierEntryId: entry.id,
          idempotencyKey: `page-${entry.id}`,
        });
      }
      for (const run of await this.repository.finalizableRuns()) {
        await this.queue.finalization({
          version: 1,
          crawlRunId: run.id,
          workspaceId: run.workspaceId,
          siteId: run.siteId,
          requestId: randomUUID(),
          idempotencyKey: `finalization-${run.id}`,
        });
      }
    } catch {
      this.logger.warn('Crawl recovery pass deferred');
    } finally {
      this.running = false;
    }
  }
}
