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
export class CrawlQueueService {
  constructor(
    @InjectQueue(CRAWL_ORCHESTRATION_QUEUE)
    private readonly orchestration: Queue<CrawlOrchestrationJob>,
    @InjectQueue(CRAWL_PAGES_QUEUE) private readonly pages: Queue<CrawlPageJob>,
    @InjectQueue(CRAWL_FINALIZATION_QUEUE)
    private readonly finalization: Queue<CrawlFinalizationJob>,
  ) {}

  private async bounded(operation: Promise<unknown>): Promise<void> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const guarded = operation.then(
      () => undefined,
      (error: unknown) => {
        throw error;
      },
    );
    try {
      await Promise.race([
        guarded,
        new Promise<never>((_resolve, reject) => {
          timeout = setTimeout(() => reject(new Error('Queue enqueue timeout')), 750);
        }),
      ]);
    } finally {
      if (timeout !== undefined) {
        clearTimeout(timeout);
      }
      void guarded.catch(() => undefined);
    }
  }

  async enqueueOrchestration(payload: CrawlOrchestrationJob): Promise<void> {
    const validated = crawlOrchestrationJobSchema.parse(payload);
    await this.bounded(
      this.orchestration.add(
        CRAWL_ORCHESTRATION_JOB,
        validated,
        crawlJobOptions(orchestrationJobId(validated.crawlRunId)),
      ),
    );
  }

  async enqueuePage(payload: CrawlPageJob): Promise<void> {
    const validated = crawlPageJobSchema.parse(payload);
    await this.bounded(
      this.pages.add(
        CRAWL_PAGE_JOB,
        validated,
        crawlJobOptions(pageJobId(validated.frontierEntryId)),
      ),
    );
  }

  async enqueueFinalization(payload: CrawlFinalizationJob): Promise<void> {
    const validated = crawlFinalizationJobSchema.parse(payload);
    await this.bounded(
      this.finalization.add(
        CRAWL_FINALIZATION_JOB,
        validated,
        crawlJobOptions(finalizationJobId(validated.crawlRunId)),
      ),
    );
  }
}
