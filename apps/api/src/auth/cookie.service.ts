import { Inject, Injectable } from '@nestjs/common';
import type { Response } from 'express';

import { APP_CONFIG, type AppConfig } from '../config/app-config.js';

@Injectable()
export class AuthCookieService {
  readonly accessCookieName: string;
  readonly refreshCookieName: string;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    const prefix = config.isProduction ? '__Host-' : '';
    this.accessCookieName = `${prefix}smartseo_access`;
    this.refreshCookieName = `${prefix}smartseo_refresh`;
  }

  set(response: Response, accessToken: string, refreshToken: string): void {
    const baseOptions = {
      httpOnly: true,
      secure: this.config.isProduction,
      sameSite: 'lax' as const,
      path: '/',
    };
    response.cookie(this.accessCookieName, accessToken, {
      ...baseOptions,
      maxAge: this.config.accessTokenTtlSeconds * 1_000,
    });
    response.cookie(this.refreshCookieName, refreshToken, {
      ...baseOptions,
      maxAge: this.config.refreshTokenTtlSeconds * 1_000,
    });
  }

  clear(response: Response): void {
    const options = {
      httpOnly: true,
      secure: this.config.isProduction,
      sameSite: 'lax' as const,
      path: '/',
    };
    response.clearCookie(this.accessCookieName, options);
    response.clearCookie(this.refreshCookieName, options);
  }
}
