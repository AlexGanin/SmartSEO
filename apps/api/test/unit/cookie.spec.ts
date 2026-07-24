import type { Response } from 'express';

import { AuthCookieService } from '../../src/auth/cookie.service.js';
import type { AppConfig } from '../../src/config/app-config.js';
import { TEST_SECRETS } from '../test-env.js';

function productionConfig(): AppConfig {
  return {
    nodeEnv: 'production',
    isProduction: true,
    databaseUrl: 'postgresql://test@localhost/test',
    redisUrl: 'redis://localhost:6379',
    webOrigin: 'https://smartseo.example',
    cookieSecret: TEST_SECRETS.cookie,
    accessTokenSecret: TEST_SECRETS.access,
    refreshTokenSecret: TEST_SECRETS.refresh,
    csrfSecret: TEST_SECRETS.csrf,
    accessTokenTtlSeconds: 900,
    refreshTokenTtlSeconds: 2_592_000,
    trustProxyHops: 0,
  };
}

describe('AuthCookieService production attributes', () => {
  it('sets host-only HttpOnly Secure SameSite cookies at the root path', () => {
    const calls: unknown[][] = [];
    const response = {
      cookie(...args: unknown[]) {
        calls.push(args);
        return response;
      },
    } as unknown as Response;
    const cookies = new AuthCookieService(productionConfig());

    cookies.set(response, 'access-token', 'refresh-token');

    expect(calls[0]).toEqual([
      '__Host-smartseo_access',
      'access-token',
      {
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 900_000,
      },
    ]);
    expect(calls[1]).toEqual([
      '__Host-smartseo_refresh',
      'refresh-token',
      {
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 2_592_000_000,
      },
    ]);
    expect(calls).toHaveLength(2);
    expect(calls.every((call) => !('domain' in (call[2] as object)))).toBe(true);
  });

  it('clears the same production cookie scope used for issuance', () => {
    const calls: unknown[][] = [];
    const response = {
      clearCookie(...args: unknown[]) {
        calls.push(args);
        return response;
      },
    } as unknown as Response;
    const cookies = new AuthCookieService(productionConfig());

    cookies.clear(response);

    expect(calls).toEqual([
      [
        '__Host-smartseo_access',
        {
          httpOnly: true,
          secure: true,
          sameSite: 'lax',
          path: '/',
        },
      ],
      [
        '__Host-smartseo_refresh',
        {
          httpOnly: true,
          secure: true,
          sameSite: 'lax',
          path: '/',
        },
      ],
    ]);
  });
});
