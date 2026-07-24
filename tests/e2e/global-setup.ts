import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

interface TestServer {
  child: ChildProcessWithoutNullStreams;
  name: string;
  output: string;
}

function runPnpm(arguments_: string[], environment: NodeJS.ProcessEnv): void {
  const pnpmCli = process.env['npm_execpath'];
  if (!pnpmCli) {
    throw new Error('pnpm CLI path is unavailable; run Playwright through pnpm');
  }

  execFileSync(process.execPath, [pnpmCli, ...arguments_], {
    cwd: process.cwd(),
    env: environment,
    stdio: 'inherit',
  });
}

function startServer(
  name: string,
  workingDirectory: string,
  arguments_: string[],
  environment: NodeJS.ProcessEnv,
): TestServer {
  const child = spawn(process.execPath, arguments_, {
    cwd: workingDirectory,
    detached: process.platform !== 'win32',
    env: environment,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const server: TestServer = { child, name, output: '' };
  const rememberOutput = (chunk: Buffer) => {
    server.output = `${server.output}${chunk.toString('utf8')}`.slice(-8_000);
  };
  child.stdout.on('data', rememberOutput);
  child.stderr.on('data', rememberOutput);
  return server;
}

async function waitForServer(server: TestServer, url: string): Promise<void> {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (server.child.exitCode !== null) {
      throw new Error(`${server.name} exited early:\n${server.output}`);
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) return;
    } catch {
      // The process is still starting.
    }
    await delay(250);
  }
  throw new Error(`${server.name} did not become ready:\n${server.output}`);
}

function stopServer(server: TestServer): void {
  if (server.child.exitCode !== null || server.child.pid === undefined) return;

  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(server.child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    } catch {
      try {
        server.child.kill();
      } catch {
        // The exact test-owned process may already have exited.
      }
    }
    return;
  }

  try {
    process.kill(-server.child.pid, 'SIGTERM');
  } catch {
    // The exact test-owned process group may already have exited.
  }
}

export default async function globalSetup(): Promise<() => void> {
  const repositoryRoot = process.cwd();
  const webPort = Number(process.env['PLAYWRIGHT_WEB_PORT'] ?? 3_000);
  const apiPort = Number(process.env['PLAYWRIGHT_API_PORT'] ?? 3_001);
  const webOrigin = `http://127.0.0.1:${webPort}`;
  const apiOrigin = `http://127.0.0.1:${apiPort}`;
  const webDistDirectory = resolve(repositoryRoot, 'apps/web/.next-e2e');
  const nextEnvironmentPath = resolve(repositoryRoot, 'apps/web/next-env.d.ts');
  const nextEnvironmentContents = readFileSync(nextEnvironmentPath);
  const databaseUrl =
    process.env['PLAYWRIGHT_DATABASE_URL'] ??
    process.env['TEST_DATABASE_URL'] ??
    'postgresql://smartseo:smartseo_local@127.0.0.1:5432/smartseo_test';
  if (!new URL(databaseUrl).pathname.includes('test')) {
    throw new Error('Playwright requires a disposable database whose name contains "test"');
  }

  const environment = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    INITIAL_OWNER_EMAIL: process.env['PLAYWRIGHT_OWNER_EMAIL'] ?? 'owner-e2e@example.test',
    INITIAL_OWNER_PASSWORD: process.env['PLAYWRIGHT_OWNER_PASSWORD'] ?? 'Owner-e2e-password-12345',
    INITIAL_OWNER_NAME: 'Владелец E2E',
    INITIAL_WORKSPACE_NAME: 'E2E workspace',
    INITIAL_WORKSPACE_SLUG: 'e2e-workspace',
  };

  rmSync(webDistDirectory, { force: true, recursive: true });
  runPnpm(['db:migrate'], environment);
  runPnpm(['db:seed'], environment);
  runPnpm(['db:seed'], environment);

  const apiServer = startServer(
    'Smart SEO API',
    resolve(repositoryRoot, 'apps/api'),
    [resolve(repositoryRoot, 'apps/api/node_modules/tsx/dist/cli.mjs'), 'src/main.ts'],
    {
      ...process.env,
      NODE_ENV: 'development',
      API_HOST: '127.0.0.1',
      API_PORT: String(apiPort),
      DATABASE_URL: databaseUrl,
      REDIS_URL: process.env['REDIS_URL'] ?? 'redis://127.0.0.1:6379',
      WEB_URL: webOrigin,
      TRUST_PROXY_HOPS: '0',
      COOKIE_SECRET: 'e2e-cookie-key-00000000000000000000000000000001',
      ACCESS_TOKEN_SECRET: 'e2e-access-key-00000000000000000000000000000001',
      REFRESH_TOKEN_SECRET: 'e2e-refresh-key-000000000000000000000000000001',
      CSRF_SECRET: 'e2e-csrf-key-000000000000000000000000000000001',
      ACCESS_TOKEN_TTL_SECONDS: '900',
      REFRESH_TOKEN_TTL_SECONDS: '2592000',
    },
  );

  let webServer: TestServer | undefined;
  try {
    await waitForServer(apiServer, `${apiOrigin}/api/v1/health/live`);
    webServer = startServer(
      'Smart SEO web',
      resolve(repositoryRoot, 'apps/web'),
      [
        resolve(repositoryRoot, 'apps/web/node_modules/next/dist/bin/next'),
        'dev',
        '--hostname',
        '127.0.0.1',
        '--port',
        String(webPort),
      ],
      {
        ...process.env,
        NEXT_DIST_DIR: '.next-e2e',
        NEXT_PUBLIC_API_URL: `${apiOrigin}/api/v1`,
      },
    );
    await waitForServer(webServer, `${webOrigin}/login`);
  } catch (error) {
    if (webServer) stopServer(webServer);
    stopServer(apiServer);
    writeFileSync(nextEnvironmentPath, nextEnvironmentContents);
    throw error;
  }

  return () => {
    if (webServer) stopServer(webServer);
    stopServer(apiServer);
    rmSync(webDistDirectory, { force: true, recursive: true });
    writeFileSync(nextEnvironmentPath, nextEnvironmentContents);
  };
}
