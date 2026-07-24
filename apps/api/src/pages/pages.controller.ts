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
  pageListQuerySchema,
  pageSnapshotListQuerySchema,
  type Connection,
  type PageListQuery,
  type PageSnapshotListQuery,
  type PageSnapshotView,
  type PageView,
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
  @ApiOkResponse({ schema: openApiSchemaRef('PageConnection') })
  list(
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Query(new ZodValidationPipe(pageListQuerySchema)) query: PageListQuery,
    @Req() request: Request,
  ): Promise<Connection<PageView>> {
    return this.pages.list(siteId, requireRequestAuth(request).userId, query);
  }

  @Get('pages/:pageId')
  @ApiOperation({ summary: 'Получить обнаруженную страницу' })
  @ApiOkResponse({ schema: openApiSchemaRef('PageView') })
  get(
    @Param('pageId', new ParseUUIDPipe()) pageId: string,
    @Req() request: Request,
  ): Promise<PageView> {
    return this.pages.get(pageId, requireRequestAuth(request).userId);
  }

  @Get('pages/:pageId/snapshots')
  @ApiOperation({ summary: 'История snapshots страницы' })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number, minimum: 1, maximum: 100 })
  @ApiOkResponse({ schema: openApiSchemaRef('PageSnapshotConnection') })
  snapshots(
    @Param('pageId', new ParseUUIDPipe()) pageId: string,
    @Query(new ZodValidationPipe(pageSnapshotListQuerySchema))
    query: PageSnapshotListQuery,
    @Req() request: Request,
  ): Promise<Connection<PageSnapshotView>> {
    return this.pages.snapshots(pageId, requireRequestAuth(request).userId, query);
  }
}
