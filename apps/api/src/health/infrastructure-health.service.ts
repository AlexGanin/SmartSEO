import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { createClient } from 'redis';

import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { DatabaseService } from '../database/database.service.js';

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
  private redisClient: HealthRedisClient | undefined;
  private redisConnection: Promise<HealthRedisClient> | undefined;

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async checkDatabase(): Promise<void> {
    await withTimeout(this.database.client.$queryRaw`SELECT 1`, HEALTH_CHECK_TIMEOUT_MS);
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
    const redisClient = this.redisClient;
    this.redisClient = undefined;
    this.redisConnection = undefined;

    const closures: Promise<unknown>[] = [];

    if (redisClient !== undefined) {
      closures.push(this.closeRedisClient(redisClient));
    }

    await Promise.allSettled(closures);
  }

  private getRedisClient(): HealthRedisClient {
    if (this.redisClient !== undefined) {
      return this.redisClient;
    }

    const client = createHealthRedisClient(this.config.redisUrl);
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
