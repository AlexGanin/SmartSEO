import { z } from 'zod';

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    ALLOW_PRIVATE_CRAWL_TARGETS: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    CRAWL_RECOVERY_INTERVAL_MS: z.coerce.number().int().min(1_000).max(300_000).default(15_000),
    CRAWL_STALE_AFTER_MS: z.coerce.number().int().min(30_000).max(3_600_000).default(300_000),
    CRAWL_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(100).max(60_000).default(5_000),
    CRAWL_HEADERS_TIMEOUT_MS: z.coerce.number().int().min(100).max(120_000).default(10_000),
    CRAWL_BODY_TIMEOUT_MS: z.coerce.number().int().min(100).max(120_000).default(20_000),
    CRAWL_OVERALL_TIMEOUT_MS: z.coerce.number().int().min(100).max(300_000).default(30_000),
    CRAWL_MAX_HEADER_BYTES: z.coerce.number().int().min(1_024).max(1_048_576).default(32_768),
    CRAWL_MAX_BODY_BYTES: z.coerce.number().int().min(1_024).max(52_428_800).default(5_242_880),
    CRAWL_MAX_SITEMAP_BYTES: z.coerce
      .number()
      .int()
      .min(1_024)
      .max(104_857_600)
      .default(10_485_760),
    CRAWL_MAX_SITEMAPS: z.coerce.number().int().min(1).max(1_000).default(100),
    CRAWL_MAX_SITEMAP_DEPTH: z.coerce.number().int().min(0).max(10).default(3),
    CRAWL_MAX_LINKS_PER_PAGE: z.coerce.number().int().min(1).max(100_000).default(5_000),
  })
  .passthrough();

export interface WorkerConfig {
  nodeEnv: 'development' | 'test' | 'production';
  databaseUrl: string;
  redisUrl: string;
  allowPrivateCrawlTargets: boolean;
  recoveryIntervalMs: number;
  staleProcessingMs: number;
  connectTimeoutMs: number;
  headersTimeoutMs: number;
  bodyTimeoutMs: number;
  overallTimeoutMs: number;
  maxHeaderBytes: number;
  maxBodyBytes: number;
  maxSitemapBytes: number;
  maxSitemaps: number;
  maxSitemapDepth: number;
  maxLinksPerPage: number;
}

export const WORKER_CONFIG = Symbol('WORKER_CONFIG');

export function loadWorkerConfig(environment: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const parsed = environmentSchema.safeParse(environment);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid worker environment: ${fields}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.ALLOW_PRIVATE_CRAWL_TARGETS) {
    throw new Error('ALLOW_PRIVATE_CRAWL_TARGETS is forbidden in production');
  }
  return {
    nodeEnv: parsed.data.NODE_ENV,
    databaseUrl: parsed.data.DATABASE_URL,
    redisUrl: parsed.data.REDIS_URL,
    allowPrivateCrawlTargets: parsed.data.ALLOW_PRIVATE_CRAWL_TARGETS,
    recoveryIntervalMs: parsed.data.CRAWL_RECOVERY_INTERVAL_MS,
    staleProcessingMs: parsed.data.CRAWL_STALE_AFTER_MS,
    connectTimeoutMs: parsed.data.CRAWL_CONNECT_TIMEOUT_MS,
    headersTimeoutMs: parsed.data.CRAWL_HEADERS_TIMEOUT_MS,
    bodyTimeoutMs: parsed.data.CRAWL_BODY_TIMEOUT_MS,
    overallTimeoutMs: parsed.data.CRAWL_OVERALL_TIMEOUT_MS,
    maxHeaderBytes: parsed.data.CRAWL_MAX_HEADER_BYTES,
    maxBodyBytes: parsed.data.CRAWL_MAX_BODY_BYTES,
    maxSitemapBytes: parsed.data.CRAWL_MAX_SITEMAP_BYTES,
    maxSitemaps: parsed.data.CRAWL_MAX_SITEMAPS,
    maxSitemapDepth: parsed.data.CRAWL_MAX_SITEMAP_DEPTH,
    maxLinksPerPage: parsed.data.CRAWL_MAX_LINKS_PER_PAGE,
  };
}
