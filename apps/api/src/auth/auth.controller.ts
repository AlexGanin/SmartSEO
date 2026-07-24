import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import {
  loginRequestSchema,
  type AuthView,
  type CsrfTokenResponse,
  type LoginRequest,
} from '@smart-seo/contracts';
import type { Request, Response } from 'express';

import { DomainError } from '../common/domain-error.js';
import { openApiSchemaRef } from '../common/openapi-schemas.js';
import { requireRequestAuth } from '../common/request-context.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AccessAuthGuard } from './access-auth.guard.js';
import { AuthService } from './auth.service.js';
import { AuthCookieService } from './cookie.service.js';
import { CsrfService } from './csrf.service.js';
import { SessionService } from './session.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AuthCookieService) private readonly cookies: AuthCookieService,
    @Inject(CsrfService) private readonly csrf: CsrfService,
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}

  @Get('csrf')
  @ApiOperation({ summary: 'Получить CSRF token для mutation-запросов' })
  @ApiOkResponse({ schema: openApiSchemaRef('CsrfTokenResponse') })
  getCsrfToken(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): CsrfTokenResponse {
    return { csrfToken: this.csrf.generateToken(request, response) };
  }

  @Post('login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Войти по email и паролю' })
  @ApiBody({ schema: openApiSchemaRef('LoginRequest') })
  @ApiOkResponse({ schema: openApiSchemaRef('AuthView') })
  async login(
    @Body(new ZodValidationPipe(loginRequestSchema)) input: LoginRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthView> {
    const result = await this.auth.login(input);
    this.cookies.set(response, result.accessToken, result.refreshToken);
    return result.view;
  }

  @Post('refresh')
  @HttpCode(204)
  @ApiCookieAuth('smartseo_refresh')
  @ApiOperation({ summary: 'Ротировать refresh token' })
  @ApiNoContentResponse({ description: 'Refresh token rotated' })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = request.cookies?.[this.cookies.refreshCookieName];
    if (typeof token !== 'string') {
      throw new DomainError('AUTH_REQUIRED', 'Сессия недействительна', 401);
    }
    try {
      const result = await this.auth.refresh(token);
      this.cookies.set(response, result.accessToken, result.refreshToken);
      return;
    } catch (error: unknown) {
      this.cookies.clear(response);
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(204)
  @ApiCookieAuth('smartseo_refresh')
  @ApiOperation({ summary: 'Завершить текущую сессию' })
  @ApiNoContentResponse({ description: 'Session revoked and cookies cleared' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const refreshToken = request.cookies?.[this.cookies.refreshCookieName];
    try {
      if (typeof refreshToken === 'string') {
        await this.sessions.revokeByRefreshToken(refreshToken);
      }
    } finally {
      this.cookies.clear(response);
    }
  }

  @Get('me')
  @UseGuards(AccessAuthGuard)
  @ApiCookieAuth('smartseo_access')
  @ApiOperation({ summary: 'Текущий пользователь и его workspace' })
  @ApiOkResponse({ schema: openApiSchemaRef('AuthView') })
  me(@Req() request: Request): Promise<AuthView> {
    return this.auth.me(requireRequestAuth(request).userId);
  }
}
