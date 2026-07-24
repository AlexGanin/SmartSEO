export const TEST_SECRETS = {
  cookie: 'test-cookie-key-00000000000000000000000000000001',
  access: 'test-access-key-00000000000000000000000000000001',
  refresh: 'test-refresh-key-000000000000000000000000000001',
  csrf: 'test-csrf-key-000000000000000000000000000000001',
} as const;

export function installTestEnvironment(databaseUrl = 'postgresql://test@127.0.0.1:1/test'): void {
  process.env['NODE_ENV'] = 'test';
  process.env['DATABASE_URL'] = databaseUrl;
  process.env['REDIS_URL'] = 'redis://127.0.0.1:1';
  process.env['WEB_URL'] = 'http://localhost:3000';
  process.env['COOKIE_SECRET'] = TEST_SECRETS.cookie;
  process.env['ACCESS_TOKEN_SECRET'] = TEST_SECRETS.access;
  process.env['REFRESH_TOKEN_SECRET'] = TEST_SECRETS.refresh;
  process.env['CSRF_SECRET'] = TEST_SECRETS.csrf;
  process.env['ACCESS_TOKEN_TTL_SECONDS'] = '900';
  process.env['REFRESH_TOKEN_TTL_SECONDS'] = '2592000';
  process.env['TRUST_PROXY_HOPS'] = '0';
}
