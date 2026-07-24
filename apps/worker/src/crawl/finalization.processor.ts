import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import { crawlFinalizationJobSchema, type CrawlFinalizationJob } from '@smart-seo/contracts';
import { CRAWL_FINALIZATION_QUEUE } from '@smart-seo/crawler';
import type { Job } from 'bullmq';

import { CrawlRepository } from './crawl.repository.js';

@Processor(CRAWL_FINALIZATION_QUEUE, { concurrency: 2 })
export class FinalizationProcessor extends WorkerHost {
  constructor(@Inject(CrawlRepository) private readonly repository: CrawlRepository) {
    super();
  }

  async process(job: Job<CrawlFinalizationJob>): Promise<void> {
    const payload = crawlFinalizationJobSchema.parse(job.data);
    await this.repository.finalize(payload.crawlRunId, payload.workspaceId, payload.siteId);
  }
}
