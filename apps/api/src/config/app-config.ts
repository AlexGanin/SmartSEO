import { z } from 'zod';

const secretSchema = z.string().min(32, 'Секрет должен содержать не менее 32 символов').max(512);

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    WEB_URL: z.url(),
    COOKIE_SECRET: secretSchema,
    ACCESS_TOKEN_SECRET: secretSchema,
    REFRESH_TOKEN_SECRET: secretSchema,
    CSRF_SECRET: secretSchema,
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3_600),
    REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().min(86_400).max(7_776_000),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  })
  .passthrough();

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  isProduction: boolean;
  databaseUrl: string;
  redisUrl: string;
  webOrigin: string;
  cookieSecret: string;
  accessTokenSecret: string;
  refreshTokenSecret: string;
  csrfSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
  trustProxyHops: number;
}

export const APP_CONFIG = Symbol('APP_CONFIG');

export function loadAppConfig(environment: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = environmentSchema.safeParse(environment);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid API environment: ${fields}`);
  }

  const webUrl = new URL(parsed.data.WEB_URL);
  if (
    webUrl.username !== '' ||
    webUrl.password !== '' ||
    webUrl.search !== '' ||
    webUrl.hash !== '' ||
    (webUrl.pathname !== '' && webUrl.pathname !== '/')
  ) {
    throw new Error('Invalid API environment: WEB_URL must be an origin without credentials');
  }
  if (parsed.data.NODE_ENV === 'production' && webUrl.protocol !== 'https:') {
    throw new Error('Invalid API environment: production WEB_URL must use HTTPS');
  }

  const secrets = [
    parsed.data.COOKIE_SECRET,
    parsed.data.ACCESS_TOKEN_SECRET,
    parsed.data.REFRESH_TOKEN_SECRET,
    parsed.data.CSRF_SECRET,
  ];
  if (new Set(secrets).size !== secrets.length) {
    throw new Error('Invalid API environment: authentication secrets must be distinct');
  }
  if (
    parsed.data.NODE_ENV === 'production' &&
    secrets.some((secret) => /change|example|development|password|secret/i.test(secret))
  ) {
    throw new Error('Invalid API environment: production secrets use unsafe placeholder values');
  }

  return {
    nodeEnv: parsed.data.NODE_ENV,
    isProduction: parsed.data.NODE_ENV === 'production',
    databaseUrl: parsed.data.DATABASE_URL,
    redisUrl: parsed.data.REDIS_URL,
    webOrigin: webUrl.origin,
    cookieSecret: parsed.data.COOKIE_SECRET,
    accessTokenSecret: parsed.data.ACCESS_TOKEN_SECRET,
    refreshTokenSecret: parsed.data.REFRESH_TOKEN_SECRET,
    csrfSecret: parsed.data.CSRF_SECRET,
    accessTokenTtlSeconds: parsed.data.ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlSeconds: parsed.data.REFRESH_TOKEN_TTL_SECONDS,
    trustProxyHops: parsed.data.TRUST_PROXY_HOPS,
  };
}
