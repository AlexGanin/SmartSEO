import { Module } from '@nestjs/common';

import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { CrawlRunsController } from './crawl-runs.controller.js';
import { CrawlRunsRepository } from './crawl-runs.repository.js';
import { CrawlRunsService } from './crawl-runs.service.js';

@Module({
  imports: [WorkspacesModule],
  controllers: [CrawlRunsController],
  providers: [CrawlRunsRepository, CrawlRunsService],
})
export class CrawlRunsModule {}
