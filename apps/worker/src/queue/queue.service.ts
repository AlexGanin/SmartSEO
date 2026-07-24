import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import {
  crawlFinalizationJobSchema,
  crawlOrchestrationJobSchema,
  crawlPageJobSchema,
  crawlScheduleTickJobSchema,
  type CrawlFinalizationJob,
  type CrawlOrchestrationJob,
  type CrawlPageJob,
  type CrawlScheduleTickJob,
} from '@smart-seo/contracts';
import {
  CRAWL_FINALIZATION_JOB,
  CRAWL_FINALIZATION_QUEUE,
  CRAWL_JOB_ATTEMPTS,
  CRAWL_MAINTENANCE_QUEUE,
  CRAWL_ORCHESTRATION_JOB,
  CRAWL_ORCHESTRATION_QUEUE,
  CRAWL_PAGE_JOB,
  CRAWL_PAGES_QUEUE,
  CRAWL_SCHEDULE_TICK_JOB,
  crawlJobOptions,
  finalizationJobId,
  orchestrationJobId,
  pageJobId,
} from '@smart-seo/crawler';
import type { Queue } from 'bullmq';

@Injectable()
export class WorkerQueueService {
  constructor(
    @InjectQueue(CRAWL_ORCHESTRATION_QUEUE)
    private readonly orchestrationQueue: Queue<CrawlOrchestrationJob>,
    @InjectQueue(CRAWL_PAGES_QUEUE) private readonly pages: Queue<CrawlPageJob>,
    @InjectQueue(CRAWL_FINALIZATION_QUEUE)
    private readonly finalizationQueue: Queue<CrawlFinalizationJob>,
    @InjectQueue(CRAWL_MAINTENANCE_QUEUE)
    private readonly maintenanceQueue: Queue<CrawlScheduleTickJob>,
  ) {}

  async orchestration(payload: CrawlOrchestrationJob): Promise<void> {
    const data = crawlOrchestrationJobSchema.parse(payload);
    await this.orchestrationQueue.add(
      CRAWL_ORCHESTRATION_JOB,
      data,
      crawlJobOptions(orchestrationJobId(data.crawlRunId)),
    );
  }

  async page(payload: CrawlPageJob): Promise<void> {
    const data = crawlPageJobSchema.parse(payload);
    await this.pages.add(CRAWL_PAGE_JOB, data, crawlJobOptions(pageJobId(data.frontierEntryId)));
  }

  async finalization(payload: CrawlFinalizationJob): Promise<void> {
    const data = crawlFinalizationJobSchema.parse(payload);
    await this.finalizationQueue.add(
      CRAWL_FINALIZATION_JOB,
      data,
      crawlJobOptions(finalizationJobId(data.crawlRunId)),
    );
  }

  async upsertSchedule(
    schedulerId: string,
    pattern: string,
    timezone: string,
    payload: CrawlScheduleTickJob,
  ): Promise<Date | null> {
    const data = crawlScheduleTickJobSchema.parse(payload);
    await this.maintenanceQueue.upsertJobScheduler(
      schedulerId,
      { pattern, tz: timezone },
      {
        name: CRAWL_SCHEDULE_TICK_JOB,
        data,
        opts: {
          attempts: CRAWL_JOB_ATTEMPTS,
          backoff: { type: 'exponential', delay: 1_000, jitter: 0.5 },
          removeOnComplete: true,
          removeOnFail: true,
        },
      },
    );
    const scheduler = await this.maintenanceQueue.getJobScheduler(schedulerId);
    return scheduler?.next === undefined ? null : new Date(scheduler.next);
  }

  removeSchedule(schedulerId: string): Promise<boolean> {
    return this.maintenanceQueue.removeJobScheduler(schedulerId);
  }

  getSchedules(start: number, end: number) {
    return this.maintenanceQueue.getJobSchedulers(start, end, true);
  }
}
