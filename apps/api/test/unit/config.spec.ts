import { loadAppConfig } from '../../src/config/app-config.js';
import { TEST_SECRETS } from '../test-env.js';

function validEnvironment(): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://test@localhost/test',
    REDIS_URL: 'redis://localhost:6379',
    WEB_URL: 'http://localhost:3000',
    COOKIE_SECRET: TEST_SECRETS.cookie,
    ACCESS_TOKEN_SECRET: TEST_SECRETS.access,
    REFRESH_TOKEN_SECRET: TEST_SECRETS.refresh,
    CSRF_SECRET: TEST_SECRETS.csrf,
    ACCESS_TOKEN_TTL_SECONDS: '900',
    REFRESH_TOKEN_TTL_SECONDS: '2592000',
    TRUST_PROXY_HOPS: '0',
  };
}

describe('loadAppConfig', () => {
  it('normalizes the configured web origin', () => {
    expect(loadAppConfig(validEnvironment()).webOrigin).toBe('http://localhost:3000');
  });

  it('rejects shared authentication secrets', () => {
    const environment = validEnvironment();
    environment['CSRF_SECRET'] = environment['COOKIE_SECRET'];
    expect(() => loadAppConfig(environment)).toThrow('authentication secrets must be distinct');
  });

  it('rejects WEB_URL values with a path', () => {
    const environment = validEnvironment();
    environment['WEB_URL'] = 'https://example.com/app';
    expect(() => loadAppConfig(environment)).toThrow('WEB_URL must be an origin');
  });

  it('requires HTTPS for the trusted production web origin', () => {
    const environment = validEnvironment();
    environment['NODE_ENV'] = 'production';
    environment['WEB_URL'] = 'http://smartseo.example';
    environment['COOKIE_SECRET'] = 'production-cookie-key-000000000000000000000001';
    environment['ACCESS_TOKEN_SECRET'] = 'production-access-key-000000000000000000000001';
    environment['REFRESH_TOKEN_SECRET'] = 'production-refresh-key-00000000000000000000001';
    environment['CSRF_SECRET'] = 'production-csrf-key-0000000000000000000000001';

    expect(() => loadAppConfig(environment)).toThrow('production WEB_URL must use HTTPS');
  });

  it('parses an explicit bounded trusted proxy hop count', () => {
    const environment = validEnvironment();
    environment['TRUST_PROXY_HOPS'] = '1';
    expect(loadAppConfig(environment).trustProxyHops).toBe(1);
  });
});
