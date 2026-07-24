import { Inject, Injectable } from '@nestjs/common';
import { doubleCsrf } from 'csrf-csrf';
import type { Request, Response } from 'express';

import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { AuthCookieService } from './cookie.service.js';

@Injectable()
export class CsrfService {
  readonly protect: ReturnType<typeof doubleCsrf>['doubleCsrfProtection'];
  private readonly generate: ReturnType<typeof doubleCsrf>['generateCsrfToken'];

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    @Inject(AuthCookieService) cookies: AuthCookieService,
  ) {
    const csrf = doubleCsrf({
      getSecret: () => config.csrfSecret,
      getSessionIdentifier: (request) =>
        request.cookies?.[cookies.refreshCookieName] ??
        request.cookies?.[cookies.accessCookieName] ??
        'anonymous',
      cookieName: `${config.isProduction ? '__Host-' : ''}smartseo_csrf`,
      cookieOptions: {
        httpOnly: true,
        secure: config.isProduction,
        sameSite: 'lax',
        path: '/',
      },
      getCsrfTokenFromRequest: (request) => request.header('x-csrf-token'),
      size: 32,
      errorConfig: {
        statusCode: 403,
        code: 'CSRF_INVALID',
        message: 'CSRF token is invalid',
      },
    });
    this.protect = csrf.doubleCsrfProtection;
    this.generate = csrf.generateCsrfToken;
  }

  generateToken(request: Request, response: Response): string {
    return this.generate(request, response, { overwrite: true });
  }
}
