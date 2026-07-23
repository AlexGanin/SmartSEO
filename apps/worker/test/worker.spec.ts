import { createWorkerApplication, runWorker } from '../src/bootstrap.js';
import { WorkerModule } from '../src/worker.module.js';

describe('worker bootstrap', () => {
  it('creates an independent Nest application context', async () => {
    const app = await createWorkerApplication({ logger: false });

    try {
      expect(app.get(WorkerModule)).toBeInstanceOf(WorkerModule);
    } finally {
      await app.close();
    }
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
