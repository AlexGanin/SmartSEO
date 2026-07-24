import { Global, Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';

import { UsersModule } from '../users/users.module.js';
import { AccessAuthGuard } from './access-auth.guard.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthCookieService } from './cookie.service.js';
import { CsrfService } from './csrf.service.js';
import { CsrfMiddleware } from './csrf.middleware.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';
import { TokenService } from './token.service.js';

@Global()
@Module({
  imports: [UsersModule, ThrottlerModule.forRoot([{ name: 'default', limit: 5, ttl: 60_000 }])],
  controllers: [AuthController],
  providers: [
    AccessAuthGuard,
    AuthService,
    AuthCookieService,
    CsrfService,
    CsrfMiddleware,
    PasswordService,
    SessionService,
    TokenService,
  ],
  exports: [
    AccessAuthGuard,
    AuthCookieService,
    CsrfMiddleware,
    CsrfService,
    SessionService,
    TokenService,
  ],
})
export class AuthModule {}
