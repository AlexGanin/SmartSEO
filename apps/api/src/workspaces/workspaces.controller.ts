import { Controller, Get, Inject, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { WorkspaceListResponse } from '@smart-seo/contracts';
import type { Request } from 'express';

import { AccessAuthGuard } from '../auth/access-auth.guard.js';
import { openApiSchemaRef } from '../common/openapi-schemas.js';
import { requireRequestAuth } from '../common/request-context.js';
import { WorkspacesService } from './workspaces.service.js';

@ApiTags('workspaces')
@ApiCookieAuth('smartseo_access')
@Controller('workspaces')
@UseGuards(AccessAuthGuard)
export class WorkspacesController {
  constructor(@Inject(WorkspacesService) private readonly workspaces: WorkspacesService) {}

  @Get()
  @ApiOperation({ summary: 'Доступные рабочие пространства' })
  @ApiOkResponse({ schema: openApiSchemaRef('WorkspaceListResponse') })
  list(@Req() request: Request): Promise<WorkspaceListResponse> {
    return this.workspaces.list(requireRequestAuth(request).userId);
  }
}
