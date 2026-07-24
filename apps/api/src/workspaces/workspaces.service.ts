import { Inject, Injectable } from '@nestjs/common';
import type { WorkspaceListResponse, WorkspaceRole } from '@smart-seo/contracts';

import { DomainError } from '../common/domain-error.js';
import { WorkspacesRepository } from './workspaces.repository.js';

@Injectable()
export class WorkspacesService {
  constructor(@Inject(WorkspacesRepository) private readonly workspaces: WorkspacesRepository) {}

  list(userId: string): Promise<WorkspaceListResponse> {
    return this.workspaces.listForUser(userId);
  }

  async requireRole(workspaceId: string, userId: string): Promise<WorkspaceRole> {
    const role = await this.workspaces.getRole(workspaceId, userId);
    if (role === null) {
      throw new DomainError('RESOURCE_NOT_FOUND', 'Ресурс не найден', 404);
    }
    return role;
  }
}
