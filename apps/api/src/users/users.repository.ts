import { Inject, Injectable } from '@nestjs/common';
import type { AuthView } from '@smart-seo/contracts';

import { DatabaseService } from '../database/database.service.js';

@Injectable()
export class UsersRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  findCredentialsByEmail(email: string) {
    return this.database.client.user.findFirst({
      where: { email, deletedAt: null },
      select: { id: true, passwordHash: true },
    });
  }

  async getAuthView(userId: string): Promise<AuthView | null> {
    const user = await this.database.client.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        name: true,
        createdAt: true,
        updatedAt: true,
        memberships: {
          where: { workspace: { deletedAt: null } },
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
        },
      },
    });
    if (user === null) {
      return null;
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      },
      workspaces: user.memberships.map((membership) => ({
        id: membership.workspace.id,
        name: membership.workspace.name,
        slug: membership.workspace.slug,
        timezone: membership.workspace.timezone,
        role: membership.role,
        createdAt: membership.workspace.createdAt.toISOString(),
        updatedAt: membership.workspace.updatedAt.toISOString(),
      })),
    };
  }
}
