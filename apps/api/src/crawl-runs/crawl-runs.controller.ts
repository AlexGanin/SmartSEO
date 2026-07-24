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
  crawlRunListQuerySchema,
  type Connection,
  type CrawlRunAccepted,
  type CrawlRunListQuery,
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
  @ApiOkResponse({ schema: openApiSchemaRef('CrawlRunConnection') })
  list(
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Query(new ZodValidationPipe(crawlRunListQuerySchema)) query: CrawlRunListQuery,
    @Req() request: Request,
  ): Promise<Connection<CrawlRunView>> {
    return this.runs.list(siteId, requireRequestAuth(request).userId, query);
  }

  @Get('crawl-runs/:crawlRunId')
  @ApiOperation({ summary: 'Получить запуск сканирования' })
  @ApiOkResponse({ schema: openApiSchemaRef('CrawlRunView') })
  get(
    @Param('crawlRunId', new ParseUUIDPipe()) crawlRunId: string,
    @Req() request: Request,
  ): Promise<CrawlRunView> {
    return this.runs.get(crawlRunId, requireRequestAuth(request).userId);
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
