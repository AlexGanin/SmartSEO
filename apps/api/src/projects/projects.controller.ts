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
  createProjectRequestSchema,
  projectListQuerySchema,
  updateProjectRequestSchema,
  type Connection,
  type CreateProjectRequest,
  type ProjectListQuery,
  type ProjectView,
  type UpdateProjectRequest,
} from '@smart-seo/contracts';
import type { Request } from 'express';

import { AccessAuthGuard } from '../auth/access-auth.guard.js';
import { openApiSchemaRef } from '../common/openapi-schemas.js';
import { requireRequestAuth } from '../common/request-context.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { ProjectsService } from './projects.service.js';

@ApiTags('projects')
@ApiCookieAuth('smartseo_access')
@UseGuards(AccessAuthGuard)
@Controller()
export class ProjectsController {
  constructor(@Inject(ProjectsService) private readonly projects: ProjectsService) {}

  @Get('workspaces/:workspaceId/projects')
  @ApiOperation({ summary: 'Проекты рабочего пространства' })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number, minimum: 1, maximum: 100 })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: ['createdAt', 'updatedAt', 'name'],
  })
  @ApiQuery({ name: 'order', required: false, enum: ['asc', 'desc'] })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['ACTIVE', 'PAUSED', 'ARCHIVED'],
  })
  @ApiOkResponse({ schema: openApiSchemaRef('ProjectConnection') })
  list(
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Query(new ZodValidationPipe(projectListQuerySchema)) query: ProjectListQuery,
    @Req() request: Request,
  ): Promise<Connection<ProjectView>> {
    return this.projects.list(workspaceId, requireRequestAuth(request).userId, query);
  }

  @Post('workspaces/:workspaceId/projects')
  @ApiOperation({ summary: 'Создать проект' })
  @ApiBody({ schema: openApiSchemaRef('CreateProjectRequest') })
  @ApiCreatedResponse({ schema: openApiSchemaRef('ProjectView') })
  create(
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Body(new ZodValidationPipe(createProjectRequestSchema)) input: CreateProjectRequest,
    @Req() request: Request,
  ): Promise<ProjectView> {
    return this.projects.create(workspaceId, requireRequestAuth(request).userId, input);
  }

  @Get('projects/:projectId')
  @ApiOperation({ summary: 'Получить проект' })
  @ApiOkResponse({ schema: openApiSchemaRef('ProjectView') })
  get(
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Req() request: Request,
  ): Promise<ProjectView> {
    return this.projects.get(projectId, requireRequestAuth(request).userId);
  }

  @Patch('projects/:projectId')
  @ApiOperation({ summary: 'Изменить проект' })
  @ApiBody({ schema: openApiSchemaRef('UpdateProjectRequest') })
  @ApiOkResponse({ schema: openApiSchemaRef('ProjectView') })
  update(
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Body(new ZodValidationPipe(updateProjectRequestSchema)) input: UpdateProjectRequest,
    @Req() request: Request,
  ): Promise<ProjectView> {
    return this.projects.update(projectId, requireRequestAuth(request).userId, input);
  }
}
