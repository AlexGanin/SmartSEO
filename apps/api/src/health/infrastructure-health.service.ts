import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { createPrismaClient, type PrismaClientHandle } from '@smart-seo/database';
import { createClient } from 'redis';

const HEALTH_CHECK_TIMEOUT_MS = 1_500;

function createHealthRedisClient(url: string) {
  return createClient({
    disableOfflineQueue: true,
    socket: {
      connectTimeout: HEALTH_CHECK_TIMEOUT_MS,
      reconnectStrategy: false,
    },
    url,
  });
}

type HealthRedisClient = ReturnType<typeof createHealthRedisClient>;

function withTimeout<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  let timeout: NodeJS.Timeout | undefined;
  const timeoutResult = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => {
      reject(new Error('Infrastructure health check timed out'));
    }, timeoutMs);
    timeout.unref();
  });

  return Promise.race([operation, timeoutResult]).finally(() => {
    if (timeout !== undefined) {
      clearTimeout(timeout);
    }
  });
}

@Injectable()
export class InfrastructureHealthService implements OnApplicationShutdown {
  private readonly logger = new Logger(InfrastructureHealthService.name);
  private prismaHandle: PrismaClientHandle | undefined;
  private redisClient: HealthRedisClient | undefined;
  private redisConnection: Promise<HealthRedisClient> | undefined;

  async checkDatabase(): Promise<void> {
    const handle = this.getPrismaHandle();
    await withTimeout(handle.prisma.$queryRaw`SELECT 1`, HEALTH_CHECK_TIMEOUT_MS);
  }

  async checkRedis(): Promise<void> {
    const client = this.getRedisClient();

    if (!client.isReady) {
      this.redisConnection ??= client.connect().finally(() => {
        this.redisConnection = undefined;
      });
      await withTimeout(this.redisConnection, HEALTH_CHECK_TIMEOUT_MS);
    }

    const response = await withTimeout(client.ping(), HEALTH_CHECK_TIMEOUT_MS);

    if (response !== 'PONG') {
      throw new Error('Redis PING returned an unexpected response');
    }
  }

  async onApplicationShutdown(): Promise<void> {
    const prismaHandle = this.prismaHandle;
    const redisClient = this.redisClient;
    this.prismaHandle = undefined;
    this.redisClient = undefined;
    this.redisConnection = undefined;

    const closures: Promise<unknown>[] = [];

    if (prismaHandle !== undefined) {
      closures.push(prismaHandle.close());
    }

    if (redisClient !== undefined) {
      closures.push(this.closeRedisClient(redisClient));
    }

    await Promise.allSettled(closures);
  }

  private getPrismaHandle(): PrismaClientHandle {
    if (this.prismaHandle !== undefined) {
      return this.prismaHandle;
    }

    const databaseUrl = process.env['DATABASE_URL'];

    if (databaseUrl === undefined || databaseUrl.trim().length === 0) {
      throw new Error('Database readiness is not configured');
    }

    this.prismaHandle = createPrismaClient({
      applicationName: 'smart-seo-api',
      connectionTimeoutMs: HEALTH_CHECK_TIMEOUT_MS,
      databaseUrl,
      queryTimeoutMs: HEALTH_CHECK_TIMEOUT_MS,
    });
    return this.prismaHandle;
  }

  private getRedisClient(): HealthRedisClient {
    if (this.redisClient !== undefined) {
      return this.redisClient;
    }

    const redisUrl = process.env['REDIS_URL'];

    if (redisUrl === undefined || redisUrl.trim().length === 0) {
      throw new Error('Redis readiness is not configured');
    }

    const client = createHealthRedisClient(redisUrl);
    client.on('error', () => {
      this.logger.warn('Redis readiness probe connection error');
    });
    this.redisClient = client;
    return client;
  }

  private async closeRedisClient(client: HealthRedisClient): Promise<void> {
    if (!client.isOpen) {
      client.destroy();
      return;
    }

    try {
      await client.close();
    } catch {
      client.destroy();
    }
  }
}
