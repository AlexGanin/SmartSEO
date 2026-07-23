import { Inject, Injectable } from '@nestjs/common';
import type { HealthDependencyStatus, LiveHealth, ReadinessHealth } from '@smart-seo/contracts';

import { InfrastructureHealthService } from './infrastructure-health.service.js';

@Injectable()
export class HealthService {
  constructor(
    @Inject(InfrastructureHealthService)
    private readonly infrastructure: InfrastructureHealthService,
  ) {}

  getLiveness(): LiveHealth {
    return {
      service: 'api',
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  async getReadiness(): Promise<ReadinessHealth> {
    const [database, redis] = await Promise.all([
      this.runCheck(() => this.infrastructure.checkDatabase()),
      this.runCheck(() => this.infrastructure.checkRedis()),
    ]);
    const ready = database === 'up' && redis === 'up';

    return {
      checks: {
        database,
        redis,
      },
      service: 'api',
      status: ready ? 'ready' : 'not_ready',
      timestamp: new Date().toISOString(),
    };
  }

  private async runCheck(check: () => Promise<void>): Promise<HealthDependencyStatus> {
    try {
      await check();
      return 'up';
    } catch {
      return 'down';
    }
  }
}
