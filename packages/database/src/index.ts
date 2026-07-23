import { PrismaPg } from '@prisma/adapter-pg';
import type { PoolConfig } from 'pg';

import { PrismaClient } from './generated/prisma/client.js';

const DEFAULT_CONNECTION_TIMEOUT_MS = 2_000;
const DEFAULT_IDLE_TIMEOUT_MS = 10_000;
const DEFAULT_QUERY_TIMEOUT_MS = 3_000;
const DEFAULT_POOL_SIZE = 10;

export interface PrismaClientFactoryOptions {
  databaseUrl: string;
  applicationName?: string;
  connectionTimeoutMs?: number;
  idleTimeoutMs?: number;
  maxConnections?: number;
  queryTimeoutMs?: number;
}

export interface PrismaClientHandle {
  prisma: PrismaClient;
  close: () => Promise<void>;
}

export type SmartSeoPrismaClient = PrismaClient;

export function createPrismaClient(options: PrismaClientFactoryOptions): PrismaClientHandle {
  if (options.databaseUrl.trim().length === 0) {
    throw new Error('DATABASE_URL must not be empty');
  }

  const queryTimeoutMs = options.queryTimeoutMs ?? DEFAULT_QUERY_TIMEOUT_MS;
  const poolConfig: PoolConfig = {
    application_name: options.applicationName ?? 'smart-seo',
    connectionString: options.databaseUrl,
    connectionTimeoutMillis: options.connectionTimeoutMs ?? DEFAULT_CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS,
    max: options.maxConnections ?? DEFAULT_POOL_SIZE,
    query_timeout: queryTimeoutMs,
    statement_timeout: queryTimeoutMs,
  };

  const adapter = new PrismaPg(poolConfig);
  const prisma = new PrismaClient({ adapter });
  let closed = false;

  return {
    prisma,
    async close(): Promise<void> {
      if (closed) {
        return;
      }

      closed = true;
      await prisma.$disconnect();
    },
  };
}
