import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import {
  createPrismaClient,
  type PrismaClientHandle,
  type SmartSeoPrismaClient,
} from '@smart-seo/database';

import { WORKER_CONFIG, type WorkerConfig } from '../config/worker-config.js';

@Injectable()
export class WorkerDatabaseService implements OnApplicationShutdown {
  private handle: PrismaClientHandle | undefined;

  constructor(@Inject(WORKER_CONFIG) private readonly config: WorkerConfig) {}

  get client(): SmartSeoPrismaClient {
    this.handle ??= createPrismaClient({
      databaseUrl: this.config.databaseUrl,
      applicationName: 'smart-seo-worker',
      queryTimeoutMs: 10_000,
    });
    return this.handle.prisma;
  }

  async onApplicationShutdown(): Promise<void> {
    const handle = this.handle;
    this.handle = undefined;
    await handle?.close();
  }
}
