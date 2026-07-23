import { Module } from '@nestjs/common';

import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';
import { InfrastructureHealthService } from './infrastructure-health.service.js';

@Module({
  controllers: [HealthController],
  providers: [HealthService, InfrastructureHealthService],
})
export class HealthModule {}
