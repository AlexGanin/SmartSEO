import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

import { DomainError } from '../common/domain-error.js';
import { AuthCookieService } from './cookie.service.js';
import { SessionService } from './session.service.js';
import { TokenService } from './token.service.js';

@Injectable()
export class AccessAuthGuard implements CanActivate {
  constructor(
    @Inject(AuthCookieService) private readonly cookies: AuthCookieService,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = request.cookies?.[this.cookies.accessCookieName];
    if (typeof token !== 'string') {
      throw new DomainError('AUTH_REQUIRED', 'Требуется авторизация', 401);
    }
    const claims = await this.tokens.verifyAccessToken(token);
    if (!(await this.sessions.isActive(claims.sessionId, claims.userId))) {
      throw new DomainError('AUTH_REQUIRED', 'Требуется авторизация', 401);
    }
    request.auth = claims;
    return true;
  }
}
