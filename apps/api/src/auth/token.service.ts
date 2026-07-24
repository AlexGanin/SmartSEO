import { randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';

import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { DomainError } from '../common/domain-error.js';

export interface AccessTokenClaims {
  userId: string;
  sessionId: string;
}

@Injectable()
export class TokenService {
  private readonly accessKey: Uint8Array;
  private readonly accessTokenTtlSeconds: number;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.accessKey = new TextEncoder().encode(config.accessTokenSecret);
    this.accessTokenTtlSeconds = config.accessTokenTtlSeconds;
  }

  createAccessToken(claims: AccessTokenClaims): Promise<string> {
    return new SignJWT({ sid: claims.sessionId, typ: 'access' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(claims.userId)
      .setJti(randomUUID())
      .setIssuedAt()
      .setExpirationTime(`${this.accessTokenTtlSeconds}s`)
      .sign(this.accessKey);
  }

  async verifyAccessToken(token: string): Promise<AccessTokenClaims> {
    try {
      const result = await jwtVerify(token, this.accessKey, {
        algorithms: ['HS256'],
        typ: 'JWT',
      });
      if (
        result.payload['typ'] !== 'access' ||
        typeof result.payload.sub !== 'string' ||
        typeof result.payload['sid'] !== 'string'
      ) {
        throw new Error('Invalid access claims');
      }
      return { userId: result.payload.sub, sessionId: result.payload['sid'] };
    } catch {
      throw new DomainError('AUTH_REQUIRED', 'Требуется авторизация', 401);
    }
  }
}
