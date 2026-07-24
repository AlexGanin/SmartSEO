import { Module } from '@nestjs/common';

import { CrawlRepository } from './crawl.repository.js';
import { CrawlRecoveryService } from './recovery.service.js';
import { CrawlerRuntimeService } from './crawler-runtime.service.js';
import { FinalizationProcessor } from './finalization.processor.js';
import { HostRateLimiter } from './host-rate-limiter.js';
import { OrchestrationProcessor } from './orchestration.processor.js';
import { PageProcessor } from './page.processor.js';
import { ScheduleReconciliationService } from './schedule-reconciliation.service.js';
import { ScheduleRepository } from './schedule.repository.js';
import { ScheduleTickProcessor } from './schedule-tick.processor.js';

@Module({
  providers: [
    CrawlRepository,
    CrawlerRuntimeService,
    HostRateLimiter,
    OrchestrationProcessor,
    PageProcessor,
    FinalizationProcessor,
    CrawlRecoveryService,
    ScheduleRepository,
    ScheduleReconciliationService,
    ScheduleTickProcessor,
  ],
})
export class CrawlModule {}
