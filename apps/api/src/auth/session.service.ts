import { createHmac, randomBytes, randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';

import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { DomainError } from '../common/domain-error.js';
import { DatabaseService } from '../database/database.service.js';

interface SessionTokens {
  sessionId: string;
  refreshToken: string;
  userId: string;
}

type RotationResult =
  { kind: 'ok'; sessionId: string; userId: string } | { kind: 'invalid' } | { kind: 'replay' };

function isSerializationConflict(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2034'
  );
}

@Injectable()
export class SessionService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private hashToken(token: string): string {
    return createHmac('sha256', this.config.refreshTokenSecret).update(token).digest('hex');
  }

  async create(userId: string): Promise<SessionTokens> {
    const refreshToken = randomBytes(32).toString('base64url');
    const session = await this.database.client.authSession.create({
      data: {
        userId,
        tokenHash: this.hashToken(refreshToken),
        familyId: randomUUID(),
        expiresAt: new Date(Date.now() + this.config.refreshTokenTtlSeconds * 1_000),
      },
      select: { id: true },
    });
    return { userId, sessionId: session.id, refreshToken };
  }

  async rotate(refreshToken: string): Promise<SessionTokens> {
    const oldTokenHash = this.hashToken(refreshToken);
    const newRefreshToken = randomBytes(32).toString('base64url');
    const newTokenHash = this.hashToken(newRefreshToken);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const result = await this.database.client.$transaction(
          async (transaction): Promise<RotationResult> => {
            const current = await transaction.authSession.findUnique({
              where: { tokenHash: oldTokenHash },
              select: {
                id: true,
                userId: true,
                familyId: true,
                expiresAt: true,
                revokedAt: true,
                replacedBySessionId: true,
                user: { select: { deletedAt: true } },
              },
            });
            if (current === null || current.user.deletedAt !== null) {
              return { kind: 'invalid' };
            }

            const now = new Date();
            if (
              current.revokedAt !== null ||
              current.replacedBySessionId !== null ||
              current.expiresAt <= now
            ) {
              await transaction.authSession.updateMany({
                where: { familyId: current.familyId, revokedAt: null },
                data: { revokedAt: now },
              });
              return { kind: 'replay' };
            }

            const replacement = await transaction.authSession.create({
              data: {
                userId: current.userId,
                tokenHash: newTokenHash,
                familyId: current.familyId,
                expiresAt: new Date(now.getTime() + this.config.refreshTokenTtlSeconds * 1_000),
              },
              select: { id: true },
            });
            const updated = await transaction.authSession.updateMany({
              where: { id: current.id, revokedAt: null, replacedBySessionId: null },
              data: {
                revokedAt: now,
                lastUsedAt: now,
                replacedBySessionId: replacement.id,
              },
            });
            if (updated.count !== 1) {
              await transaction.authSession.updateMany({
                where: { familyId: current.familyId, revokedAt: null },
                data: { revokedAt: now },
              });
              return { kind: 'replay' };
            }
            return { kind: 'ok', userId: current.userId, sessionId: replacement.id };
          },
          { isolationLevel: 'Serializable' },
        );

        if (result.kind === 'ok') {
          return {
            userId: result.userId,
            sessionId: result.sessionId,
            refreshToken: newRefreshToken,
          };
        }
        throw new DomainError(
          result.kind === 'replay' ? 'REFRESH_TOKEN_REUSED' : 'AUTH_REQUIRED',
          'Сессия недействительна',
          401,
        );
      } catch (error: unknown) {
        if (isSerializationConflict(error) && attempt < 2) {
          continue;
        }
        throw error;
      }
    }
    throw new DomainError('AUTH_REQUIRED', 'Сессия недействительна', 401);
  }

  async isActive(sessionId: string, userId: string): Promise<boolean> {
    const session = await this.database.client.authSession.findFirst({
      where: {
        id: sessionId,
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: { deletedAt: null },
      },
      select: { id: true },
    });
    return session !== null;
  }

  async revoke(sessionId: string): Promise<void> {
    await this.database.client.authSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeByRefreshToken(refreshToken: string): Promise<void> {
    await this.database.client.authSession.updateMany({
      where: { tokenHash: this.hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
