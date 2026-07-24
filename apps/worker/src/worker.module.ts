import { Module } from '@nestjs/common';

import { WorkerConfigModule } from './config/config.module.js';
import { CrawlModule } from './crawl/crawl.module.js';
import { WorkerDatabaseModule } from './database/database.module.js';
import { WorkerQueueModule } from './queue/queue.module.js';

@Module({
  imports: [WorkerConfigModule, WorkerDatabaseModule, WorkerQueueModule, CrawlModule],
})
export class WorkerModule {}
