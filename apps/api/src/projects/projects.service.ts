import { Inject, Injectable } from '@nestjs/common';
import type {
  Connection,
  CreateProjectRequest,
  ProjectListQuery,
  ProjectView,
  UpdateProjectRequest,
  WorkspaceRole,
} from '@smart-seo/contracts';

import { DomainError } from '../common/domain-error.js';
import { decodeCursor, encodeCursor } from '../common/cursor-pagination.js';
import { RolePolicyService } from '../workspaces/role-policy.service.js';
import { WorkspacesService } from '../workspaces/workspaces.service.js';
import { ProjectsRepository } from './projects.repository.js';

type ProjectRecord = Awaited<ReturnType<ProjectsRepository['create']>>;

function toView(project: ProjectRecord): ProjectView {
  return {
    id: project.id,
    workspaceId: project.workspaceId,
    name: project.name,
    description: project.description,
    status: project.status,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

@Injectable()
export class ProjectsService {
  constructor(
    @Inject(ProjectsRepository) private readonly projects: ProjectsRepository,
    @Inject(WorkspacesService) private readonly workspaces: WorkspacesService,
    @Inject(RolePolicyService) private readonly policy: RolePolicyService,
  ) {}

  async list(
    workspaceId: string,
    userId: string,
    query: ProjectListQuery,
  ): Promise<Connection<ProjectView>> {
    await this.workspaces.requireRole(workspaceId, userId);
    const cursor = decodeCursor(query.cursor, query.sort, query.order);
    const records = await this.projects.list(workspaceId, query, cursor);
    const hasNextPage = records.length > query.limit;
    const items = records.slice(0, query.limit);
    const lastItem = items.at(-1);
    return {
      items: items.map(toView),
      pageInfo: {
        hasNextPage,
        nextCursor:
          hasNextPage && lastItem !== undefined
            ? encodeCursor(lastItem, query.sort, query.order)
            : null,
      },
    };
  }

  async create(
    workspaceId: string,
    userId: string,
    input: CreateProjectRequest,
  ): Promise<ProjectView> {
    const role = await this.workspaces.requireRole(workspaceId, userId);
    this.policy.assertWrite(role);
    return toView(await this.projects.create(workspaceId, input));
  }

  async get(projectId: string, userId: string): Promise<ProjectView> {
    const accessible = await this.requireAccessible(projectId, userId);
    return toView(accessible);
  }

  async update(
    projectId: string,
    userId: string,
    input: UpdateProjectRequest,
  ): Promise<ProjectView> {
    const accessible = await this.requireAccessible(projectId, userId);
    const role = accessible.workspace.members[0]?.role;
    if (role === undefined) {
      throw new DomainError('RESOURCE_NOT_FOUND', 'Ресурс не найден', 404);
    }
    this.policy.assertWrite(role);
    return toView(await this.projects.update(projectId, accessible.workspaceId, input));
  }

  async requireAccessible(projectId: string, userId: string) {
    const accessible = await this.projects.findAccessible(projectId, userId);
    if (accessible === null) {
      throw new DomainError('RESOURCE_NOT_FOUND', 'Ресурс не найден', 404);
    }
    return accessible;
  }

  roleOf(accessible: Awaited<ReturnType<ProjectsRepository['findAccessible']>>): WorkspaceRole {
    const role = accessible?.workspace.members[0]?.role;
    if (role === undefined) {
      throw new DomainError('RESOURCE_NOT_FOUND', 'Ресурс не найден', 404);
    }
    return role;
  }
}
