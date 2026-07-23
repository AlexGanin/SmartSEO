import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { LiveHealth, ReadinessHealth } from '@smart-seo/contracts';

import { HealthService } from './health.service.js';

const liveResponseSchema = {
  type: 'object',
  required: ['status', 'service', 'timestamp'],
  properties: {
    status: { type: 'string', enum: ['ok'] },
    service: { type: 'string', enum: ['api'] },
    timestamp: { type: 'string', format: 'date-time' },
  },
};

const readyResponseSchema = {
  type: 'object',
  required: ['status', 'service', 'timestamp', 'checks'],
  properties: {
    status: {
      type: 'string',
      enum: ['ready', 'not_ready'],
    },
    service: { type: 'string', enum: ['api'] },
    timestamp: { type: 'string', format: 'date-time' },
    checks: {
      type: 'object',
      required: ['database', 'redis'],
      properties: {
        database: {
          type: 'string',
          enum: ['up', 'down'],
        },
        redis: {
          type: 'string',
          enum: ['up', 'down'],
        },
      },
    },
  },
};

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(@Inject(HealthService) private readonly healthService: HealthService) {}

  @Get('live')
  @ApiOperation({ summary: 'Проверка доступности процесса API' })
  @ApiOkResponse({ schema: liveResponseSchema })
  getLiveness(): LiveHealth {
    return this.healthService.getLiveness();
  }

  @Get('ready')
  @ApiOperation({
    summary: 'Проверка готовности PostgreSQL и Redis',
  })
  @ApiOkResponse({ schema: readyResponseSchema })
  @ApiServiceUnavailableResponse({ schema: readyResponseSchema })
  async getReadiness(): Promise<ReadinessHealth> {
    const readiness = await this.healthService.getReadiness();

    if (readiness.status === 'not_ready') {
      throw new ServiceUnavailableException(readiness);
    }

    return readiness;
  }
}
