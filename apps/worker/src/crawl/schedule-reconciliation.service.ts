import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { siteScheduleId, ScheduleValidationError, validateCrawlSchedule } from '@smart-seo/crawler';

import { WORKER_CONFIG, type WorkerConfig } from '../config/worker-config.js';
import { WorkerQueueService } from '../queue/queue.service.js';
import { ScheduleRepository } from './schedule.repository.js';

const SCHEDULER_PAGE_SIZE = 100;
const SCHEDULER_PREFIX = 'site-crawl-';

@Injectable()
export class ScheduleReconciliationService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(ScheduleReconciliationService.name);
  private timer: ReturnType<typeof setInterval> | undefined;
  private running = false;

  constructor(
    @Inject(ScheduleRepository) private readonly repository: ScheduleRepository,
    @Inject(WorkerQueueService) private readonly queue: WorkerQueueService,
    @Inject(WORKER_CONFIG) private readonly config: WorkerConfig,
  ) {}

  onModuleInit(): void {
    void this.reconcile();
    this.timer = setInterval(() => void this.reconcile(), this.config.recoveryIntervalMs);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  async reconcile(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      const expected = new Set<string>();
      for (const target of await this.repository.targets()) {
        const schedulerId = siteScheduleId(target.siteId);
        const enabled =
          target.crawlEnabled &&
          target.scheduleCron !== null &&
          target.site.status === 'ACTIVE' &&
          target.site.deletedAt === null &&
          target.site.project.deletedAt === null &&
          target.workspace.deletedAt === null;
        if (!enabled) {
          await this.queue.removeSchedule(schedulerId);
          await this.repository.markDisabled(
            target.workspaceId,
            target.siteId,
            target.scheduleRevision,
          );
          continue;
        }
        expected.add(schedulerId);
        try {
          const schedule = validateCrawlSchedule(
            target.scheduleCron ?? '',
            target.workspace.timezone,
          );
          const nextRunAt = await this.queue.upsertSchedule(
            schedulerId,
            schedule.pattern,
            schedule.timezone,
            {
              version: 1,
              workspaceId: target.workspaceId,
              siteId: target.siteId,
              scheduleRevision: target.scheduleRevision,
            },
          );
          await this.repository.markRegistered(
            target.workspaceId,
            target.siteId,
            target.scheduleRevision,
            nextRunAt,
          );
        } catch (error: unknown) {
          const errorCode =
            error instanceof ScheduleValidationError
              ? error.code
              : 'SCHEDULE_RECONCILIATION_FAILED';
          await this.repository.markError(
            target.workspaceId,
            target.siteId,
            target.scheduleRevision,
            errorCode,
          );
          this.logger.warn(`Schedule reconciliation deferred code=${errorCode}`);
        }
      }

      const registeredIds: string[] = [];
      for (let start = 0; ; start += SCHEDULER_PAGE_SIZE) {
        const schedulers = await this.queue.getSchedules(start, start + SCHEDULER_PAGE_SIZE - 1);
        for (const scheduler of schedulers) {
          if (scheduler.key.startsWith(SCHEDULER_PREFIX)) {
            registeredIds.push(scheduler.key);
          }
        }
        if (schedulers.length < SCHEDULER_PAGE_SIZE) {
          break;
        }
      }
      for (const registeredId of registeredIds) {
        if (!expected.has(registeredId)) {
          await this.queue.removeSchedule(registeredId);
        }
      }
    } catch {
      this.logger.warn('Schedule reconciliation pass deferred');
    } finally {
      this.running = false;
    }
  }
}
