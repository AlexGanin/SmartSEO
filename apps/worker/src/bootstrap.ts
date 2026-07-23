import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { WorkerModule } from './worker.module.js';

type WorkerSignal = 'SIGINT' | 'SIGTERM';

export interface CreateWorkerApplicationOptions {
  logger?: false;
}

export interface ClosableWorkerApplication {
  close: () => Promise<void>;
}

export interface RunWorkerOptions {
  createApplication?: () => Promise<ClosableWorkerApplication>;
  waitForSignal?: () => Promise<WorkerSignal>;
}

export async function createWorkerApplication(
  options: CreateWorkerApplicationOptions = {},
): Promise<INestApplicationContext> {
  return NestFactory.createApplicationContext(
    WorkerModule,
    options.logger === false ? { logger: false } : {},
  );
}

export function waitForWorkerSignal(): Promise<WorkerSignal> {
  return new Promise((resolve) => {
    const keepAlive = setInterval(() => undefined, 60_000);

    const cleanup = (): void => {
      clearInterval(keepAlive);
      process.removeListener('SIGINT', handleInterrupt);
      process.removeListener('SIGTERM', handleTermination);
    };
    const finish = (signal: WorkerSignal): void => {
      cleanup();
      resolve(signal);
    };
    const handleInterrupt = (): void => {
      finish('SIGINT');
    };
    const handleTermination = (): void => {
      finish('SIGTERM');
    };

    process.once('SIGINT', handleInterrupt);
    process.once('SIGTERM', handleTermination);
  });
}

export async function runWorker(options: RunWorkerOptions = {}): Promise<void> {
  const app = await (options.createApplication ?? createWorkerApplication)();

  try {
    await (options.waitForSignal ?? waitForWorkerSignal)();
  } finally {
    await app.close();
  }
}
