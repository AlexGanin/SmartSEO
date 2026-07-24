import {
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  pageAuditListQuerySchema,
  pageSnapshotListQuerySchema,
  type PageAuditConnection,
  type PageAuditListQuery,
  type PageDetailView,
  type PageSnapshotListQuery,
  type PageSnapshotHistoryConnection,
} from '@smart-seo/contracts';
import type { Request } from 'express';

import { AccessAuthGuard } from '../auth/access-auth.guard.js';
import { openApiSchemaRef } from '../common/openapi-schemas.js';
import { requireRequestAuth } from '../common/request-context.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { PagesService } from './pages.service.js';

@ApiTags('pages')
@ApiCookieAuth('smartseo_access')
@UseGuards(AccessAuthGuard)
@Controller()
export class PagesController {
  constructor(@Inject(PagesService) private readonly pages: PagesService) {}

  @Get('sites/:siteId/pages')
  @ApiOperation({ summary: 'Обнаруженные страницы сайта' })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number, minimum: 1, maximum: 100 })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: ['url', 'httpStatus', 'lastCheckedAt', 'firstDiscoveredAt'],
  })
  @ApiQuery({ name: 'order', required: false, enum: ['asc', 'desc'] })
  @ApiQuery({ name: 'httpStatusGroup', required: false, enum: ['2xx', '3xx', '4xx', '5xx'] })
  @ApiQuery({ name: 'httpStatus', required: false, type: Number })
  @ApiQuery({ name: 'isIndexable', required: false, enum: ['true', 'false'] })
  @ApiQuery({
    name: 'discoverySource',
    required: false,
    enum: ['ROOT', 'SITEMAP', 'LINK', 'REDIRECT', 'MANUAL'],
  })
  @ApiQuery({ name: 'hasError', required: false, enum: ['true', 'false'] })
  @ApiQuery({ name: 'hasNoindex', required: false, enum: ['true', 'false'] })
  @ApiQuery({ name: 'robotsAllowed', required: false, enum: ['true', 'false'] })
  @ApiQuery({ name: 'canonicalToOther', required: false, enum: ['true', 'false'] })
  @ApiOkResponse({ schema: openApiSchemaRef('PageAuditConnection') })
  list(
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Query(new ZodValidationPipe(pageAuditListQuerySchema)) query: PageAuditListQuery,
    @Req() request: Request,
  ): Promise<PageAuditConnection> {
    return this.pages.list(siteId, requireRequestAuth(request).userId, query);
  }

  @Get('pages/:pageId')
  @ApiOperation({ summary: 'Получить обнаруженную страницу' })
  @ApiOkResponse({ schema: openApiSchemaRef('PageDetailView') })
  get(
    @Param('pageId', new ParseUUIDPipe()) pageId: string,
    @Req() request: Request,
  ): Promise<PageDetailView> {
    return this.pages.get(pageId, requireRequestAuth(request).userId);
  }

  @Get('pages/:pageId/snapshots')
  @ApiOperation({ summary: 'История snapshots страницы' })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number, minimum: 1, maximum: 100 })
  @ApiOkResponse({ schema: openApiSchemaRef('PageSnapshotHistoryConnection') })
  snapshots(
    @Param('pageId', new ParseUUIDPipe()) pageId: string,
    @Query(new ZodValidationPipe(pageSnapshotListQuerySchema))
    query: PageSnapshotListQuery,
    @Req() request: Request,
  ): Promise<PageSnapshotHistoryConnection> {
    return this.pages.snapshots(pageId, requireRequestAuth(request).userId, query);
  }
}
