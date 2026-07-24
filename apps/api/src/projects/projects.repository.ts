import { Inject, Injectable } from '@nestjs/common';
import type {
  CreateProjectRequest,
  ProjectListQuery,
  UpdateProjectRequest,
} from '@smart-seo/contracts';

import { DatabaseService } from '../database/database.service.js';
import type { DecodedCursor } from '../common/cursor-pagination.js';

@Injectable()
export class ProjectsRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  create(workspaceId: string, input: CreateProjectRequest) {
    return this.database.client.project.create({
      data: {
        workspaceId,
        name: input.name,
        description: input.description ?? null,
      },
    });
  }

  list(workspaceId: string, query: ProjectListQuery, cursor: DecodedCursor | null) {
    const orderBy =
      query.sort === 'name'
        ? { name: query.order }
        : query.sort === 'updatedAt'
          ? { updatedAt: query.order }
          : { createdAt: query.order };
    const direction = query.order === 'asc' ? 'gt' : 'lt';
    const cursorWhere =
      cursor === null
        ? {}
        : query.sort === 'name'
          ? {
              OR: [
                { name: { [direction]: cursor.key } },
                { name: cursor.key, id: { [direction]: cursor.id } },
              ],
            }
          : query.sort === 'updatedAt'
            ? {
                OR: [
                  { updatedAt: { [direction]: new Date(cursor.key) } },
                  { updatedAt: new Date(cursor.key), id: { [direction]: cursor.id } },
                ],
              }
            : {
                OR: [
                  { createdAt: { [direction]: new Date(cursor.key) } },
                  { createdAt: new Date(cursor.key), id: { [direction]: cursor.id } },
                ],
              };
    return this.database.client.project.findMany({
      where: {
        workspaceId,
        deletedAt: null,
        ...(query.status === undefined ? {} : { status: query.status }),
        ...cursorWhere,
      },
      orderBy: [orderBy, { id: query.order }],
      take: query.limit + 1,
    });
  }

  findAccessible(projectId: string, userId: string) {
    return this.database.client.project.findFirst({
      where: {
        id: projectId,
        deletedAt: null,
        workspace: {
          deletedAt: null,
          members: { some: { userId, user: { deletedAt: null } } },
        },
      },
      include: {
        workspace: {
          select: {
            members: {
              where: { userId },
              select: { role: true },
              take: 1,
            },
          },
        },
      },
    });
  }

  update(projectId: string, workspaceId: string, input: UpdateProjectRequest) {
    return this.database.client.project.update({
      where: { id_workspaceId: { id: projectId, workspaceId } },
      data: {
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.description === undefined ? {} : { description: input.description }),
        ...(input.status === undefined ? {} : { status: input.status }),
      },
    });
  }
}
