import 'reflect-metadata';

import { pathToFileURL } from 'node:url';

import type { INestApplication } from '@nestjs/common';
import { config as loadEnvironment } from 'dotenv';

import { createApiApplication } from './bootstrap.js';

const DEFAULT_API_PORT = 3_001;
const DEFAULT_API_HOST = '127.0.0.1';

loadEnvironment({
  path: new URL('../../../.env', import.meta.url),
  quiet: true,
});

function resolvePort(rawPort: string | undefined): number {
  const port = rawPort === undefined ? DEFAULT_API_PORT : Number(rawPort);

  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  return port;
}

export async function bootstrapApi(): Promise<INestApplication> {
  const app = await createApiApplication();

  try {
    await app.listen(
      resolvePort(process.env['API_PORT']),
      process.env['API_HOST']?.trim() || DEFAULT_API_HOST,
    );
    return app;
  } catch (error: unknown) {
    await app.close();
    throw error;
  }
}

const entryPoint = process.argv[1];

if (entryPoint !== undefined && import.meta.url === pathToFileURL(entryPoint).href) {
  void bootstrapApi().catch(() => {
    console.error('Smart SEO API failed to start.');
    process.exitCode = 1;
  });
}
