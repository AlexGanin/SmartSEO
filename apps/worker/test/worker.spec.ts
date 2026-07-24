import { runWorker } from '../src/bootstrap.js';
import { loadWorkerConfig } from '../src/config/worker-config.js';
import { HostRateLimiter } from '../src/crawl/host-rate-limiter.js';

describe('worker bootstrap', () => {
  it('loads a test worker configuration without opening infrastructure connections', () => {
    expect(
      loadWorkerConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://test:test@127.0.0.1:55432/test',
        REDIS_URL: 'redis://127.0.0.1:6379/15',
      }),
    ).toMatchObject({
      nodeEnv: 'test',
      allowPrivateCrawlTargets: false,
      maxSitemaps: 100,
      maxSitemapDepth: 3,
    });
  });

  it('rejects private-target crawling in production', () => {
    expect(() =>
      loadWorkerConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://database/smartseo',
        REDIS_URL: 'redis://redis:6379',
        ALLOW_PRIVATE_CRAWL_TARGETS: 'true',
      }),
    ).toThrow('ALLOW_PRIVATE_CRAWL_TARGETS is forbidden in production');
  });

  it('stays active until a termination signal and then closes exactly once', async () => {
    let closeCalls = 0;
    let releaseSignal = (): void => {
      throw new Error('Signal waiter was not initialized');
    };
    const signal = new Promise<'SIGTERM'>((resolve) => {
      releaseSignal = () => {
        resolve('SIGTERM');
      };
    });
    const context = {
      async close() {
        closeCalls += 1;
      },
    };

    let settled = false;
    const runningWorker = runWorker({
      async createApplication() {
        return context;
      },
      waitForSignal() {
        return signal;
      },
    }).finally(() => {
      settled = true;
    });

    await Promise.resolve();
    expect(settled).toBe(false);
    expect(closeCalls).toBe(0);

    releaseSignal();
    await runningWorker;

    expect(settled).toBe(true);
    expect(closeCalls).toBe(1);
  });
});

describe('HostRateLimiter job deadline', () => {
  it('fails before a rate-limit wait would exceed the job timeout', async () => {
    const limiter = new HostRateLimiter();
    await limiter.run('deadline.example', 0.1, 1, async () => undefined);
    let operationCalls = 0;

    await expect(
      limiter.run(
        'deadline.example',
        0.1,
        1,
        async () => {
          operationCalls += 1;
        },
        Date.now() + 5,
      ),
    ).rejects.toMatchObject({
      code: 'RESPONSE_TIMEOUT',
      retryable: true,
    });
    expect(operationCalls).toBe(0);
  });
});
