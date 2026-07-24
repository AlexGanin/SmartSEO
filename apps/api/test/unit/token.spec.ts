import { decodeJwt } from 'jose';

import { TokenService } from '../../src/auth/token.service.js';
import { TEST_SECRETS } from '../test-env.js';

const config = {
  nodeEnv: 'test' as const,
  isProduction: false,
  databaseUrl: 'postgresql://test@localhost/test',
  redisUrl: 'redis://localhost:6379',
  webOrigin: 'http://localhost:3000',
  cookieSecret: TEST_SECRETS.cookie,
  accessTokenSecret: TEST_SECRETS.access,
  refreshTokenSecret: TEST_SECRETS.refresh,
  csrfSecret: TEST_SECRETS.csrf,
  accessTokenTtlSeconds: 900,
  refreshTokenTtlSeconds: 2_592_000,
  trustProxyHops: 0,
};

describe('TokenService', () => {
  const tokens = new TokenService(config);

  it('creates a 15 minute HS256 access token with user and active session claims', async () => {
    const token = await tokens.createAccessToken({
      userId: '6cb99a7d-a79d-4f04-814b-f252aed37a67',
      sessionId: '5de14848-4fa9-4fb2-92cc-e2d05835e55d',
    });
    const payload = decodeJwt(token);
    expect(payload.sub).toBe('6cb99a7d-a79d-4f04-814b-f252aed37a67');
    expect(payload['sid']).toBe('5de14848-4fa9-4fb2-92cc-e2d05835e55d');
    expect(payload.exp).toBeDefined();
    expect(payload.iat).toBeDefined();
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(config.accessTokenTtlSeconds);
    expect(payload.jti).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
    );
    await expect(tokens.verifyAccessToken(token)).resolves.toEqual({
      userId: '6cb99a7d-a79d-4f04-814b-f252aed37a67',
      sessionId: '5de14848-4fa9-4fb2-92cc-e2d05835e55d',
    });
  });

  it('rejects a token signed with another key', async () => {
    const other = new TokenService({ ...config, accessTokenSecret: `${TEST_SECRETS.access}x` });
    const token = await other.createAccessToken({
      userId: '6cb99a7d-a79d-4f04-814b-f252aed37a67',
      sessionId: '5de14848-4fa9-4fb2-92cc-e2d05835e55d',
    });
    await expect(tokens.verifyAccessToken(token)).rejects.toMatchObject({
      code: 'AUTH_REQUIRED',
    });
  });
});
