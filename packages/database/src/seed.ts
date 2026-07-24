import { pathToFileURL } from 'node:url';

import argon2 from 'argon2';
import { config as loadEnvironment } from 'dotenv';

import { createPrismaClient } from './index.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export function normalizeSeedEmail(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (normalized.length > 320 || !EMAIL_PATTERN.test(normalized)) {
    throw new Error('INITIAL_OWNER_EMAIL must be a valid email address');
  }
  return normalized;
}

function requiredEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

export async function seedInitialOwner(): Promise<void> {
  const databaseUrl = requiredEnvironment('DATABASE_URL');
  const email = normalizeSeedEmail(requiredEnvironment('INITIAL_OWNER_EMAIL'));
  const password = requiredEnvironment('INITIAL_OWNER_PASSWORD');
  if (password.length < 12 || password.length > 256) {
    throw new Error('INITIAL_OWNER_PASSWORD must contain between 12 and 256 characters');
  }

  const workspaceName = process.env['INITIAL_WORKSPACE_NAME']?.trim() || 'Основное пространство';
  const workspaceSlug = process.env['INITIAL_WORKSPACE_SLUG']?.trim().toLowerCase() || 'default';
  if (!SLUG_PATTERN.test(workspaceSlug) || workspaceSlug.length > 120) {
    throw new Error('INITIAL_WORKSPACE_SLUG must be a lowercase kebab-case slug');
  }

  const handle = createPrismaClient({
    databaseUrl,
    applicationName: 'smart-seo-seed',
    queryTimeoutMs: 15_000,
  });

  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await handle.prisma.$transaction(
          async (transaction) => {
            const existingUser = await transaction.user.findUnique({
              where: { email },
              select: { id: true, deletedAt: true },
            });
            if (existingUser !== null && existingUser.deletedAt !== null) {
              throw new Error('INITIAL_OWNER_EMAIL belongs to a soft-deleted user');
            }

            const user =
              existingUser ??
              (await transaction.user.create({
                data: {
                  email,
                  passwordHash: await argon2.hash(password, {
                    type: argon2.argon2id,
                    memoryCost: 65_536,
                    timeCost: 3,
                    parallelism: 1,
                    hashLength: 32,
                  }),
                  name: process.env['INITIAL_OWNER_NAME']?.trim() || null,
                },
                select: { id: true },
              }));

            const existingWorkspace = await transaction.workspace.findUnique({
              where: { slug: workspaceSlug },
              select: { id: true, deletedAt: true },
            });
            if (existingWorkspace !== null && existingWorkspace.deletedAt !== null) {
              throw new Error('INITIAL_WORKSPACE_SLUG belongs to a soft-deleted workspace');
            }
            const workspace =
              existingWorkspace ??
              (await transaction.workspace.create({
                data: { name: workspaceName, slug: workspaceSlug },
                select: { id: true },
              }));

            const existingMembership = await transaction.workspaceMember.findUnique({
              where: {
                workspaceId_userId: {
                  workspaceId: workspace.id,
                  userId: user.id,
                },
              },
              select: { role: true },
            });
            if (existingMembership !== null && existingMembership.role !== 'OWNER') {
              throw new Error('Existing initial owner membership does not have OWNER role');
            }
            if (existingMembership === null) {
              await transaction.workspaceMember.create({
                data: {
                  workspaceId: workspace.id,
                  userId: user.id,
                  role: 'OWNER',
                },
              });
            }
          },
          { isolationLevel: 'Serializable' },
        );
        console.info('Initial owner membership is ready.');
        return;
      } catch (error: unknown) {
        if (
          attempt < 2 &&
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          ((error as { code?: unknown }).code === 'P2034' ||
            (error as { code?: unknown }).code === 'P2002')
        ) {
          continue;
        }
        throw error;
      }
    }
    throw new Error('Initial owner seed could not complete after serialization retries');
  } finally {
    await handle.close();
  }
}

loadEnvironment({
  path: new URL('../../../.env', import.meta.url),
  quiet: true,
});

const entryPoint = process.argv[1];
if (entryPoint !== undefined && import.meta.url === pathToFileURL(entryPoint).href) {
  void seedInitialOwner().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown seed error';
    console.error(`Initial owner seed failed: ${message}`);
    process.exitCode = 1;
  });
}
