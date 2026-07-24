import { Inject, Injectable } from '@nestjs/common';
import { normalizedEmailSchema, type AuthView, type LoginRequest } from '@smart-seo/contracts';

import { DomainError } from '../common/domain-error.js';
import { UsersRepository } from '../users/users.repository.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';
import { TokenService } from './token.service.js';

export interface AuthResult {
  view: AuthView;
  accessToken: string;
  refreshToken: string;
}

export const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,p=1,t=3$bcHGwwXiJAdqfe2y6j+GVw$pkT82wcvAdzscCNtDjDPN/+LrllVKhv22XvxQ1ORUiY';

@Injectable()
export class AuthService {
  constructor(
    @Inject(UsersRepository) private readonly users: UsersRepository,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(TokenService) private readonly tokens: TokenService,
  ) {}

  async login(input: LoginRequest): Promise<AuthResult> {
    const email = normalizedEmailSchema.parse(input.email);
    const user = await this.users.findCredentialsByEmail(email);
    const valid = await this.passwords.verify(
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
      input.password,
    );
    if (!valid || user === null) {
      throw new DomainError('INVALID_CREDENTIALS', 'Неверный email или пароль', 401);
    }
    const session = await this.sessions.create(user.id);
    return this.createResult(user.id, session.sessionId, session.refreshToken);
  }

  async refresh(refreshToken: string): Promise<AuthResult> {
    const session = await this.sessions.rotate(refreshToken);
    return this.createResult(session.userId, session.sessionId, session.refreshToken);
  }

  async me(userId: string): Promise<AuthView> {
    const view = await this.users.getAuthView(userId);
    if (view === null) {
      throw new DomainError('AUTH_REQUIRED', 'Требуется авторизация', 401);
    }
    return view;
  }

  private async createResult(
    userId: string,
    sessionId: string,
    refreshToken: string,
  ): Promise<AuthResult> {
    const view = await this.me(userId);
    const accessToken = await this.tokens.createAccessToken({ userId, sessionId });
    return { view, accessToken, refreshToken };
  }
}
