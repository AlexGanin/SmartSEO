import { Inject, Injectable } from '@nestjs/common';
import type { WorkspaceListResponse, WorkspaceRole } from '@smart-seo/contracts';

import { DatabaseService } from '../database/database.service.js';

@Injectable()
export class WorkspacesRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async listForUser(userId: string): Promise<WorkspaceListResponse> {
    const memberships = await this.database.client.workspaceMember.findMany({
      where: { userId, user: { deletedAt: null }, workspace: { deletedAt: null } },
      orderBy: { createdAt: 'asc' },
      select: {
        role: true,
        workspace: {
          select: {
            id: true,
            name: true,
            slug: true,
            timezone: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });
    return {
      items: memberships.map(({ role, workspace }) => ({
        ...workspace,
        role,
        createdAt: workspace.createdAt.toISOString(),
        updatedAt: workspace.updatedAt.toISOString(),
      })),
    };
  }

  async getRole(workspaceId: string, userId: string): Promise<WorkspaceRole | null> {
    const membership = await this.database.client.workspaceMember.findFirst({
      where: {
        workspaceId,
        userId,
        user: { deletedAt: null },
        workspace: { deletedAt: null },
      },
      select: { role: true },
    });
    return membership?.role ?? null;
  }
}
