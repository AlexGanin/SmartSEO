import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  createSiteRequestSchema,
  siteListQuerySchema,
  updateSiteRequestSchema,
  updateSiteSettingsRequestSchema,
  type Connection,
  type CreateSiteRequest,
  type SiteListQuery,
  type SiteDashboard,
  type SiteSettingsView,
  type SiteView,
  type UpdateSiteRequest,
  type UpdateSiteSettingsRequest,
} from '@smart-seo/contracts';
import type { Request } from 'express';

import { AccessAuthGuard } from '../auth/access-auth.guard.js';
import { openApiSchemaRef } from '../common/openapi-schemas.js';
import { requireRequestAuth } from '../common/request-context.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { SitesService } from './sites.service.js';

@ApiTags('sites')
@ApiCookieAuth('smartseo_access')
@UseGuards(AccessAuthGuard)
@Controller()
export class SitesController {
  constructor(@Inject(SitesService) private readonly sites: SitesService) {}

  @Get('projects/:projectId/sites')
  @ApiOperation({ summary: 'Сайты проекта' })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number, minimum: 1, maximum: 100 })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: ['createdAt', 'updatedAt', 'name'],
  })
  @ApiQuery({ name: 'order', required: false, enum: ['asc', 'desc'] })
  @ApiOkResponse({ schema: openApiSchemaRef('SiteConnection') })
  list(
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Query(new ZodValidationPipe(siteListQuerySchema)) query: SiteListQuery,
    @Req() request: Request,
  ): Promise<Connection<SiteView>> {
    return this.sites.list(projectId, requireRequestAuth(request).userId, query);
  }

  @Post('projects/:projectId/sites')
  @ApiOperation({ summary: 'Добавить сайт без сетевого запроса' })
  @ApiBody({ schema: openApiSchemaRef('CreateSiteRequest') })
  @ApiCreatedResponse({ schema: openApiSchemaRef('SiteView') })
  create(
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Body(new ZodValidationPipe(createSiteRequestSchema)) input: CreateSiteRequest,
    @Req() request: Request,
  ): Promise<SiteView> {
    return this.sites.create(projectId, requireRequestAuth(request).userId, input);
  }

  @Get('sites/:siteId')
  @ApiOperation({ summary: 'Получить сайт' })
  @ApiOkResponse({ schema: openApiSchemaRef('SiteView') })
  get(
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Req() request: Request,
  ): Promise<SiteView> {
    return this.sites.get(siteId, requireRequestAuth(request).userId);
  }

  @Get('sites/:siteId/dashboard')
  @ApiOperation({ summary: 'Dashboard технического аудита сайта' })
  @ApiOkResponse({ schema: openApiSchemaRef('SiteDashboard') })
  dashboard(
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Req() request: Request,
  ): Promise<SiteDashboard> {
    return this.sites.dashboard(siteId, requireRequestAuth(request).userId);
  }

  @Patch('sites/:siteId')
  @ApiOperation({ summary: 'Изменить сайт' })
  @ApiBody({ schema: openApiSchemaRef('UpdateSiteRequest') })
  @ApiOkResponse({ schema: openApiSchemaRef('SiteView') })
  update(
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Body(new ZodValidationPipe(updateSiteRequestSchema)) input: UpdateSiteRequest,
    @Req() request: Request,
  ): Promise<SiteView> {
    return this.sites.update(siteId, requireRequestAuth(request).userId, input);
  }

  @Get('sites/:siteId/settings')
  @ApiOperation({ summary: 'Получить настройки сайта' })
  @ApiOkResponse({ schema: openApiSchemaRef('SiteSettingsView') })
  getSettings(
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Req() request: Request,
  ): Promise<SiteSettingsView> {
    return this.sites.getSettings(siteId, requireRequestAuth(request).userId);
  }

  @Patch('sites/:siteId/settings')
  @ApiOperation({ summary: 'Изменить настройки сайта' })
  @ApiBody({ schema: openApiSchemaRef('UpdateSiteSettingsRequest') })
  @ApiOkResponse({ schema: openApiSchemaRef('SiteSettingsView') })
  updateSettings(
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Body(new ZodValidationPipe(updateSiteSettingsRequestSchema))
    input: UpdateSiteSettingsRequest,
    @Req() request: Request,
  ): Promise<SiteSettingsView> {
    return this.sites.updateSettings(siteId, requireRequestAuth(request).userId, input);
  }
}
