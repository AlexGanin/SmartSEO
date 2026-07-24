import type { WorkerConfig } from '../src/config/worker-config.js';
import { ScheduleReconciliationService } from '../src/crawl/schedule-reconciliation.service.js';
import type { ScheduleRepository } from '../src/crawl/schedule.repository.js';
import type { WorkerQueueService } from '../src/queue/queue.service.js';

describe('schedule reconciliation', () => {
  it('upserts the stable site scheduler and records its revision', async () => {
    const upserts: {
      id: string;
      pattern: string;
      timezone: string;
      revision: number;
    }[] = [];
    const registrations: { siteId: string; revision: number }[] = [];
    const repository = {
      async targets() {
        return [
          {
            siteId: 'aa09583c-160d-43a5-a5a8-81dd4013bf21',
            workspaceId: 'ba09583c-160d-43a5-a5a8-81dd4013bf22',
            crawlEnabled: true,
            scheduleCron: '0 * * * *',
            scheduleRevision: 7,
            site: {
              status: 'ACTIVE',
              deletedAt: null,
              project: { deletedAt: null },
            },
            workspace: { timezone: 'Europe/Moscow', deletedAt: null },
          },
        ];
      },
      async markRegistered(_workspaceId: string, siteId: string, revision: number) {
        registrations.push({ siteId, revision });
      },
      async markDisabled() {
        throw new Error('Unexpected disable');
      },
      async markError() {
        throw new Error('Unexpected error');
      },
    } as unknown as ScheduleRepository;
    const queue = {
      async upsertSchedule(
        id: string,
        pattern: string,
        timezone: string,
        payload: { scheduleRevision: number },
      ) {
        upserts.push({ id, pattern, timezone, revision: payload.scheduleRevision });
        return new Date('2026-07-24T18:00:00.000Z');
      },
      async removeSchedule() {
        return false;
      },
      async getSchedules() {
        return [];
      },
    } as unknown as WorkerQueueService;
    const service = new ScheduleReconciliationService(repository, queue, {
      recoveryIntervalMs: 15_000,
    } as unknown as WorkerConfig);

    await service.reconcile();
    await service.reconcile();

    expect(upserts).toEqual([
      {
        id: 'site-crawl-aa09583c-160d-43a5-a5a8-81dd4013bf21',
        pattern: '0 * * * *',
        timezone: 'Europe/Moscow',
        revision: 7,
      },
      {
        id: 'site-crawl-aa09583c-160d-43a5-a5a8-81dd4013bf21',
        pattern: '0 * * * *',
        timezone: 'Europe/Moscow',
        revision: 7,
      },
    ]);
    expect(registrations).toHaveLength(2);
  });

  it('removes disabled registrations without creating a replacement', async () => {
    const removed: string[] = [];
    const repository = {
      async targets() {
        return [
          {
            siteId: 'aa09583c-160d-43a5-a5a8-81dd4013bf21',
            workspaceId: 'ba09583c-160d-43a5-a5a8-81dd4013bf22',
            crawlEnabled: false,
            scheduleCron: '0 * * * *',
            scheduleRevision: 8,
            site: {
              status: 'ACTIVE',
              deletedAt: null,
              project: { deletedAt: null },
            },
            workspace: { timezone: 'Europe/Moscow', deletedAt: null },
          },
        ];
      },
      async markDisabled() {
        return undefined;
      },
    } as unknown as ScheduleRepository;
    const queue = {
      async removeSchedule(id: string) {
        removed.push(id);
        return true;
      },
      async getSchedules() {
        return [];
      },
    } as unknown as WorkerQueueService;
    const service = new ScheduleReconciliationService(repository, queue, {
      recoveryIntervalMs: 15_000,
    } as unknown as WorkerConfig);

    await service.reconcile();

    expect(removed).toEqual(['site-crawl-aa09583c-160d-43a5-a5a8-81dd4013bf21']);
  });
});
