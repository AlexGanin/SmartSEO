import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import {
  createPrismaClient,
  type PrismaClientHandle,
  type SmartSeoPrismaClient,
} from '@smart-seo/database';

import { APP_CONFIG, type AppConfig } from '../config/app-config.js';

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private handle: PrismaClientHandle | undefined;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  get client(): SmartSeoPrismaClient {
    this.handle ??= createPrismaClient({
      applicationName: 'smart-seo-api',
      databaseUrl: this.config.databaseUrl,
    });
    return this.handle.prisma;
  }

  async onApplicationShutdown(): Promise<void> {
    const handle = this.handle;
    this.handle = undefined;
    await handle?.close();
  }
}
