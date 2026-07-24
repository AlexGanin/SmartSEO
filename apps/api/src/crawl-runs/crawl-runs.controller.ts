import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  crawlRunChangesQuerySchema,
  crawlRunHistoryListQuerySchema,
  type CrawlRunAccepted,
  type CrawlRunChangesQuery,
  type CrawlRunChangesResponse,
  type CrawlRunDetail,
  type CrawlRunHistoryConnection,
  type CrawlRunHistoryListQuery,
  type CrawlRunView,
} from '@smart-seo/contracts';
import type { Request } from 'express';

import { AccessAuthGuard } from '../auth/access-auth.guard.js';
import { openApiSchemaRef } from '../common/openapi-schemas.js';
import { requireRequestAuth } from '../common/request-context.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { CrawlRunsService } from './crawl-runs.service.js';

@ApiTags('crawl-runs')
@ApiCookieAuth('smartseo_access')
@UseGuards(AccessAuthGuard)
@Controller()
export class CrawlRunsController {
  constructor(@Inject(CrawlRunsService) private readonly runs: CrawlRunsService) {}

  @Post('sites/:siteId/crawl-runs')
  @HttpCode(202)
  @ApiOperation({ summary: 'Запустить сканирование сайта' })
  @ApiAcceptedResponse({ schema: openApiSchemaRef('CrawlRunAccepted') })
  start(
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Req() request: Request,
  ): Promise<CrawlRunAccepted> {
    return this.runs.start(siteId, requireRequestAuth(request).userId, request.requestId);
  }

  @Get('sites/:siteId/crawl-runs')
  @ApiOperation({ summary: 'История запусков сканирования сайта' })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number, minimum: 1, maximum: 100 })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: ['createdAt', 'startedAt', 'finishedAt', 'duration'],
  })
  @ApiQuery({ name: 'order', required: false, enum: ['asc', 'desc'] })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['QUEUED', 'RUNNING', 'CANCELLING', 'CANCELLED', 'COMPLETED', 'FAILED'],
  })
  @ApiQuery({ name: 'trigger', required: false, enum: ['MANUAL', 'SCHEDULED', 'API'] })
  @ApiOkResponse({ schema: openApiSchemaRef('CrawlRunHistoryConnection') })
  list(
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Query(new ZodValidationPipe(crawlRunHistoryListQuerySchema))
    query: CrawlRunHistoryListQuery,
    @Req() request: Request,
  ): Promise<CrawlRunHistoryConnection> {
    return this.runs.list(siteId, requireRequestAuth(request).userId, query);
  }

  @Get('crawl-runs/:crawlRunId')
  @ApiOperation({ summary: 'Получить запуск сканирования' })
  @ApiOkResponse({ schema: openApiSchemaRef('CrawlRunDetail') })
  get(
    @Param('crawlRunId', new ParseUUIDPipe()) crawlRunId: string,
    @Req() request: Request,
  ): Promise<CrawlRunDetail> {
    return this.runs.get(crawlRunId, requireRequestAuth(request).userId);
  }

  @Get('crawl-runs/:crawlRunId/changes')
  @ApiOperation({ summary: 'Изменения относительно предыдущего завершённого обхода' })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number, minimum: 1, maximum: 100 })
  @ApiQuery({
    name: 'code',
    required: false,
    enum: [
      'ADDED',
      'REMOVED',
      'HTTP_STATUS_CHANGED',
      'REDIRECT_TARGET_CHANGED',
      'INDEXABILITY_CHANGED',
      'TITLE_CHANGED',
      'DESCRIPTION_CHANGED',
      'H1_CHANGED',
      'CANONICAL_CHANGED',
      'ROBOTS_CHANGED',
      'CONTENT_CHANGED',
      'SEO_CHANGED',
    ],
  })
  @ApiOkResponse({ schema: openApiSchemaRef('CrawlRunChangesResponse') })
  changes(
    @Param('crawlRunId', new ParseUUIDPipe()) crawlRunId: string,
    @Query(new ZodValidationPipe(crawlRunChangesQuerySchema)) query: CrawlRunChangesQuery,
    @Req() request: Request,
  ): Promise<CrawlRunChangesResponse> {
    return this.runs.changes(crawlRunId, requireRequestAuth(request).userId, query);
  }

  @Post('crawl-runs/:crawlRunId/cancel')
  @HttpCode(202)
  @ApiOperation({ summary: 'Отменить запуск сканирования' })
  @ApiAcceptedResponse({ schema: openApiSchemaRef('CrawlRunView') })
  cancel(
    @Param('crawlRunId', new ParseUUIDPipe()) crawlRunId: string,
    @Req() request: Request,
  ): Promise<CrawlRunView> {
    return this.runs.cancel(crawlRunId, requireRequestAuth(request).userId, request.requestId);
  }
}
