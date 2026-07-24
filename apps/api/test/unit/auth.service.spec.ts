import { AuthService, DUMMY_PASSWORD_HASH } from '../../src/auth/auth.service.js';
import type { PasswordService } from '../../src/auth/password.service.js';
import type { SessionService } from '../../src/auth/session.service.js';
import type { TokenService } from '../../src/auth/token.service.js';
import type { UsersRepository } from '../../src/users/users.repository.js';

describe('AuthService login timing defense', () => {
  it('verifies the fixed Argon2id dummy hash when an email does not exist', async () => {
    let verification: { hash: string; password: string } | undefined;
    const users = {
      findCredentialsByEmail: () => Promise.resolve(null),
    } as unknown as UsersRepository;
    const passwords = {
      verify(hash: string, password: string) {
        verification = { hash, password };
        return Promise.resolve(false);
      },
    } as PasswordService;
    const auth = new AuthService(users, passwords, {} as SessionService, {} as TokenService);

    await expect(
      auth.login({ email: 'missing@example.test', password: 'candidate' }),
    ).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
      status: 401,
    });
    expect(verification).toEqual({ hash: DUMMY_PASSWORD_HASH, password: 'candidate' });
    expect(DUMMY_PASSWORD_HASH).toMatch(/^\$argon2id\$/u);
  });
});
