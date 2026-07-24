import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { crawlScheduleTickJobSchema, type CrawlScheduleTickJob } from '@smart-seo/contracts';
import {
  CRAWL_MAINTENANCE_QUEUE,
  ScheduleValidationError,
  validateCrawlSchedule,
} from '@smart-seo/crawler';
import type { Job } from 'bullmq';

import { WorkerQueueService } from '../queue/queue.service.js';
import { ScheduleRepository } from './schedule.repository.js';

function tickId(siteId: string, jobId: string | undefined): string {
  const digest = createHash('sha256')
    .update(jobId ?? 'missing-job-id')
    .digest('base64url');
  return `schedule-${siteId}-${digest}`;
}

@Processor(CRAWL_MAINTENANCE_QUEUE, { concurrency: 2 })
export class ScheduleTickProcessor extends WorkerHost {
  private readonly logger = new Logger(ScheduleTickProcessor.name);

  constructor(
    @Inject(ScheduleRepository) private readonly repository: ScheduleRepository,
    @Inject(WorkerQueueService) private readonly queue: WorkerQueueService,
  ) {
    super();
  }

  async process(job: Job<CrawlScheduleTickJob>): Promise<void> {
    const payload = crawlScheduleTickJobSchema.parse(job.data);
    const target = await this.repository.tickTarget(payload);
    if (target === null || target.scheduleCron === null) {
      return;
    }
    try {
      validateCrawlSchedule(target.scheduleCron, target.workspace.timezone);
    } catch (error: unknown) {
      const code = error instanceof ScheduleValidationError ? error.code : 'SCHEDULE_TICK_INVALID';
      await this.repository.markError(
        payload.workspaceId,
        payload.siteId,
        payload.scheduleRevision,
        code,
      );
      return;
    }
    const run = await this.repository.claimScheduledRun(
      payload,
      tickId(payload.siteId, job.id),
      new Date(job.timestamp),
    );
    if (run === null) {
      return;
    }
    try {
      const requestId = randomUUID();
      await this.queue.orchestration({
        version: 1,
        crawlRunId: run.id,
        workspaceId: run.workspaceId,
        siteId: run.siteId,
        requestId,
        idempotencyKey: `orchestration-${run.id}`,
      });
    } catch {
      this.logger.warn(`Scheduled orchestration enqueue deferred siteId=${payload.siteId}`);
    }
  }
}
