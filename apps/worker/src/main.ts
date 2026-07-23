import 'reflect-metadata';

import { pathToFileURL } from 'node:url';

import { config as loadEnvironment } from 'dotenv';

import { runWorker } from './bootstrap.js';

loadEnvironment({
  path: new URL('../../../.env', import.meta.url),
  quiet: true,
});

const entryPoint = process.argv[1];

if (entryPoint !== undefined && import.meta.url === pathToFileURL(entryPoint).href) {
  void runWorker().catch(() => {
    console.error('Smart SEO worker failed.');
    process.exitCode = 1;
  });
}
