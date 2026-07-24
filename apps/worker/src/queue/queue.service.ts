import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import {
  crawlFinalizationJobSchema,
  crawlOrchestrationJobSchema,
  crawlPageJobSchema,
  type CrawlFinalizationJob,
  type CrawlOrchestrationJob,
  type CrawlPageJob,
} from '@smart-seo/contracts';
import {
  CRAWL_FINALIZATION_JOB,
  CRAWL_FINALIZATION_QUEUE,
  CRAWL_ORCHESTRATION_JOB,
  CRAWL_ORCHESTRATION_QUEUE,
  CRAWL_PAGE_JOB,
  CRAWL_PAGES_QUEUE,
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
}
