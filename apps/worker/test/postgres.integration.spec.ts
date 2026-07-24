import { randomUUID } from 'node:crypto';

import { createPrismaClient, type PrismaClientHandle } from '@smart-seo/database';

import { CrawlRepository } from '../src/crawl/crawl.repository.js';
import { ScheduleRepository } from '../src/crawl/schedule.repository.js';
import { WorkerDatabaseService } from '../src/database/database.service.js';

const databaseUrl = process.env['TEST_DATABASE_URL'];
const integration = databaseUrl === undefined ? describe.skip : describe;

integration('Stage 2 PostgreSQL crawler invariants', () => {
  let database: PrismaClientHandle;
  let repository: CrawlRepository;
  let schedules: ScheduleRepository;

  async function createTenant(label: string) {
    const suffix = randomUUID();
    const user = await database.prisma.user.create({
      data: {
        email: `${label}-${suffix}@example.test`,
        passwordHash: 'integration-only-not-a-real-login-hash',
      },
    });
    const workspace = await database.prisma.workspace.create({
      data: { name: `${label} workspace`, slug: `${label}-${suffix}` },
    });
    await database.prisma.workspaceMember.create({
      data: { userId: user.id, workspaceId: workspace.id, role: 'OWNER' },
    });
    const project = await database.prisma.project.create({
      data: { workspaceId: workspace.id, name: `${label} project` },
    });
    const site = await database.prisma.site.create({
      data: {
        workspaceId: workspace.id,
        projectId: project.id,
        name: `${label} site`,
        baseUrl: `https://${label}-${suffix}.example.test/`,
        normalizedHost: `${label}-${suffix}.example.test`,
        defaultScheme: 'HTTPS',
      },
    });
    await database.prisma.siteSettings.create({
      data: {
        siteId: site.id,
        workspaceId: workspace.id,
        maxPages: 100,
      },
    });
    return { user, workspace, project, site };
  }

  beforeAll(async () => {
    if (databaseUrl === undefined || !new URL(databaseUrl).pathname.includes('test')) {
      throw new Error('TEST_DATABASE_URL must point to a disposable test database');
    }
    database = createPrismaClient({
      databaseUrl,
      applicationName: 'smart-seo-stage2-worker-integration',
      queryTimeoutMs: 10_000,
    });
    repository = new CrawlRepository({
      client: database.prisma,
    } as WorkerDatabaseService);
    schedules = new ScheduleRepository({
      client: database.prisma,
    } as WorkerDatabaseService);
  });

  afterAll(async () => {
    await database?.close();
  });

  it('allows only one active run per site under a concurrent race', async () => {
    const { workspace, site } = await createTenant('active-run');

    const attempts = await Promise.allSettled([
      database.prisma.crawlRun.create({
        data: { workspaceId: workspace.id, siteId: site.id },
      }),
      database.prisma.crawlRun.create({
        data: { workspaceId: workspace.id, siteId: site.id },
      }),
    ]);

    expect(attempts.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter(({ status }) => status === 'rejected')).toHaveLength(1);
    expect(
      await database.prisma.crawlRun.count({
        where: {
          siteId: site.id,
          status: { in: ['QUEUED', 'RUNNING', 'CANCELLING'] },
        },
      }),
    ).toBe(1);

    await database.prisma.crawlRun.updateMany({
      where: { siteId: site.id },
      data: { status: 'FAILED', finishedAt: new Date() },
    });
  });

  it('enforces tenant-consistent composite foreign keys', async () => {
    const first = await createTenant('tenant-a');
    const second = await createTenant('tenant-b');

    await expect(
      database.prisma.page.create({
        data: {
          workspaceId: first.workspace.id,
          siteId: second.site.id,
          url: 'https://tenant-b.example.test/',
          normalizedUrl: 'https://tenant-b.example.test/',
          path: '/',
        },
      }),
    ).rejects.toBeDefined();

    expect(
      await database.prisma.page.count({
        where: { workspaceId: first.workspace.id, siteId: second.site.id },
      }),
    ).toBe(0);
  });

  it('keeps snapshots append-only and unique per run/page', async () => {
    const { workspace, site } = await createTenant('snapshot');
    const [firstRun, secondRun] = await Promise.all([
      database.prisma.crawlRun.create({
        data: {
          workspaceId: workspace.id,
          siteId: site.id,
          status: 'COMPLETED',
          finishedAt: new Date(),
        },
      }),
      database.prisma.crawlRun.create({
        data: {
          workspaceId: workspace.id,
          siteId: site.id,
          status: 'COMPLETED',
          finishedAt: new Date(),
        },
      }),
    ]);
    const page = await database.prisma.page.create({
      data: {
        workspaceId: workspace.id,
        siteId: site.id,
        url: site.baseUrl,
        normalizedUrl: site.baseUrl,
        path: '/',
      },
    });
    const snapshot = await database.prisma.pageSnapshot.create({
      data: {
        workspaceId: workspace.id,
        siteId: site.id,
        pageId: page.id,
        crawlRunId: firstRun.id,
        fetchedUrl: site.baseUrl,
        finalUrl: site.baseUrl,
        httpStatus: 200,
        contentType: 'text/html',
        crawlDepth: 0,
        discoverySource: 'ROOT',
        robotsAllowed: true,
        isIndexable: true,
      },
    });

    await expect(
      database.prisma.pageSnapshot.create({
        data: {
          workspaceId: workspace.id,
          siteId: site.id,
          pageId: page.id,
          crawlRunId: firstRun.id,
          fetchedUrl: site.baseUrl,
          finalUrl: site.baseUrl,
          crawlDepth: 0,
          discoverySource: 'ROOT',
        },
      }),
    ).rejects.toBeDefined();
    await expect(
      database.prisma.pageSnapshot.update({
        where: { id: snapshot.id },
        data: { title: 'mutated' },
      }),
    ).rejects.toThrow(/page snapshots are immutable/u);
    await expect(
      database.prisma.pageSnapshot.delete({ where: { id: snapshot.id } }),
    ).rejects.toThrow(/page snapshots are immutable/u);

    await database.prisma.pageSnapshot.create({
      data: {
        workspaceId: workspace.id,
        siteId: site.id,
        pageId: page.id,
        crawlRunId: secondRun.id,
        fetchedUrl: site.baseUrl,
        finalUrl: site.baseUrl,
        httpStatus: 200,
        contentType: 'text/html',
        crawlDepth: 0,
        discoverySource: 'ROOT',
        robotsAllowed: true,
        isIndexable: true,
      },
    });
    expect(await database.prisma.pageSnapshot.count({ where: { pageId: page.id } })).toBe(2);
  });

  it('deduplicates frontier delivery and keeps cancellation counters idempotent', async () => {
    const { workspace, site } = await createTenant('frontier');
    const run = await database.prisma.crawlRun.create({
      data: {
        workspaceId: workspace.id,
        siteId: site.id,
        status: 'RUNNING',
        startedAt: new Date(),
      },
    });
    const candidate = {
      url: site.baseUrl,
      normalizedUrl: site.baseUrl,
      path: '/',
      depth: 0,
      discoverySource: 'ROOT' as const,
    };

    const discoveries = await Promise.all([
      repository.discover(run.id, workspace.id, site.id, [candidate, candidate]),
      repository.discover(run.id, workspace.id, site.id, [candidate]),
    ]);
    const frontierId = discoveries.flat()[0]?.id;
    expect(frontierId).toBeDefined();
    expect(
      await database.prisma.crawlFrontier.count({
        where: { crawlRunId: run.id },
      }),
    ).toBe(1);
    await Promise.all([
      repository.markQueued(frontierId as string, run.id, workspace.id, site.id),
      repository.markQueued(frontierId as string, run.id, workspace.id, site.id),
    ]);
    expect(
      await database.prisma.crawlRun.findUniqueOrThrow({
        where: { id: run.id },
        select: { discoveredCount: true, queuedCount: true },
      }),
    ).toEqual({ discoveredCount: 1, queuedCount: 1 });

    const claims = await Promise.all([
      repository.claimFrontier(frontierId as string, run.id, workspace.id, site.id),
      repository.claimFrontier(frontierId as string, run.id, workspace.id, site.id),
    ]);
    expect(claims.filter((claim) => claim !== null)).toHaveLength(1);
    await Promise.all([
      repository.cancelProcessing(frontierId as string, run.id, workspace.id, site.id),
      repository.cancelProcessing(frontierId as string, run.id, workspace.id, site.id),
    ]);
    await database.prisma.crawlRun.update({
      where: { id: run.id },
      data: { status: 'CANCELLING' },
    });
    await expect(
      Promise.all([
        repository.finalize(run.id, workspace.id, site.id),
        repository.finalize(run.id, workspace.id, site.id),
      ]),
    ).resolves.toEqual([true, true]);
    expect(
      await database.prisma.crawlRun.findUniqueOrThrow({
        where: { id: run.id },
        select: {
          status: true,
          discoveredCount: true,
          queuedCount: true,
          processedCount: true,
          successCount: true,
          errorCount: true,
          skippedCount: true,
          finishedAt: true,
        },
      }),
    ).toEqual({
      status: 'CANCELLED',
      discoveredCount: 1,
      queuedCount: 0,
      processedCount: 1,
      successCount: 0,
      errorCount: 0,
      skippedCount: 1,
      finishedAt: expect.any(Date),
    });
  });

  it('recovers stale processing once without inflating queued counters', async () => {
    const { workspace, site } = await createTenant('recovery');
    const run = await database.prisma.crawlRun.create({
      data: {
        workspaceId: workspace.id,
        siteId: site.id,
        status: 'RUNNING',
        startedAt: new Date(),
        discoveredCount: 1,
      },
    });
    const frontier = await database.prisma.crawlFrontier.create({
      data: {
        crawlRunId: run.id,
        workspaceId: workspace.id,
        siteId: site.id,
        url: site.baseUrl,
        normalizedUrl: site.baseUrl,
        path: '/',
        depth: 0,
        discoverySource: 'ROOT',
        status: 'PROCESSING',
        attemptCount: 1,
        processingStartedAt: new Date(Date.now() - 60_000),
      },
    });

    await repository.recoverStale(new Date());
    await repository.recoverStale(new Date());
    expect(
      await database.prisma.crawlFrontier.findUniqueOrThrow({
        where: { id: frontier.id },
        select: { status: true, processingStartedAt: true, attemptCount: true },
      }),
    ).toEqual({
      status: 'QUEUED',
      processingStartedAt: null,
      attemptCount: 1,
    });
    expect(
      await database.prisma.crawlRun.findUniqueOrThrow({
        where: { id: run.id },
        select: { queuedCount: true },
      }),
    ).toEqual({ queuedCount: 1 });

    await database.prisma.crawlRun.update({
      where: { id: run.id },
      data: { status: 'CANCELLING' },
    });
    await repository.finalize(run.id, workspace.id, site.id);
  });

  it('cancels queued scheduled runs when their start conditions become stale', async () => {
    for (const scenario of ['disabled', 'paused', 'revision'] as const) {
      const { workspace, site } = await createTenant(`stale-schedule-${scenario}`);
      await database.prisma.siteSettings.update({
        where: { siteId: site.id },
        data: {
          crawlEnabled: true,
          scheduleCron: '0 * * * *',
          scheduleRevision: 1,
        },
      });
      const payload = {
        version: 1 as const,
        workspaceId: workspace.id,
        siteId: site.id,
        scheduleRevision: 1,
      };
      const run = await schedules.claimScheduledRun(
        payload,
        `schedule-${site.id}-${scenario}`,
        new Date('2026-07-24T10:00:00.000Z'),
      );
      expect(run).not.toBeNull();
      if (run === null) {
        throw new Error('Expected a scheduled crawl run');
      }
      expect(run.scheduleRevision).toBe(1);

      if (scenario === 'disabled') {
        await database.prisma.siteSettings.update({
          where: { siteId: site.id },
          data: { crawlEnabled: false },
        });
      } else if (scenario === 'paused') {
        await database.prisma.site.update({
          where: { id: site.id },
          data: { status: 'PAUSED' },
        });
      } else {
        await database.prisma.siteSettings.update({
          where: { siteId: site.id },
          data: { scheduleCron: '15 * * * *', scheduleRevision: 2 },
        });
      }

      await expect(
        repository.claimOrchestration(run.id, workspace.id, site.id),
      ).resolves.toMatchObject({
        status: 'CANCELLED',
        startedAt: null,
        robotsFetchedAt: null,
        errorCode: 'CRAWL_START_CONDITIONS_CHANGED',
      });
      await expect(
        database.prisma.crawlFrontier.count({ where: { crawlRunId: run.id } }),
      ).resolves.toBe(0);
      await expect(
        database.prisma.pageSnapshot.count({ where: { crawlRunId: run.id } }),
      ).resolves.toBe(0);
    }
  });

  it('serializes a scheduled claim behind an in-flight settings change', async () => {
    const { workspace, site } = await createTenant('concurrent-stale-schedule');
    await database.prisma.siteSettings.update({
      where: { siteId: site.id },
      data: {
        crawlEnabled: true,
        scheduleCron: '0 * * * *',
        scheduleRevision: 1,
      },
    });
    const run = await schedules.claimScheduledRun(
      {
        version: 1,
        workspaceId: workspace.id,
        siteId: site.id,
        scheduleRevision: 1,
      },
      `schedule-${site.id}-concurrent`,
      new Date('2026-07-24T10:00:00.000Z'),
    );
    if (run === null) {
      throw new Error('Expected a scheduled crawl run');
    }

    let notifySettingsLocked = (): void => undefined;
    const settingsLocked = new Promise<void>((resolve) => {
      notifySettingsLocked = resolve;
    });
    let releaseSettings = (): void => undefined;
    const settingsRelease = new Promise<void>((resolve) => {
      releaseSettings = resolve;
    });
    const disabling = database.prisma.$transaction(async (transaction) => {
      await transaction.siteSettings.update({
        where: { siteId: site.id },
        data: { crawlEnabled: false },
      });
      notifySettingsLocked();
      await settingsRelease;
    });
    await settingsLocked;

    let claimFinished = false;
    const claim = repository.claimOrchestration(run.id, workspace.id, site.id).finally(() => {
      claimFinished = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(claimFinished).toBe(false);

    releaseSettings();
    await disabling;
    await expect(claim).resolves.toMatchObject({
      status: 'CANCELLED',
      startedAt: null,
      robotsFetchedAt: null,
      errorCode: 'CRAWL_START_CONDITIONS_CHANGED',
    });
  });

  it('cannot finalize a running crawl before initial discovery commits atomically', async () => {
    const { workspace, site } = await createTenant('discovery-marker');
    const run = await database.prisma.crawlRun.create({
      data: {
        workspaceId: workspace.id,
        siteId: site.id,
        status: 'RUNNING',
        startedAt: new Date(),
      },
    });

    await expect(repository.finalize(run.id, workspace.id, site.id)).resolves.toBe(false);
    expect(
      await database.prisma.crawlRun.findUniqueOrThrow({
        where: { id: run.id },
        select: { status: true, robotsFetchedAt: true },
      }),
    ).toEqual({ status: 'RUNNING', robotsFetchedAt: null });

    await repository.discover(run.id, workspace.id, site.id, [], 'User-agent: *\nAllow: /');
    expect(
      await database.prisma.crawlRun.findUniqueOrThrow({
        where: { id: run.id },
        select: { status: true, robotsText: true, robotsFetchedAt: true },
      }),
    ).toEqual({
      status: 'RUNNING',
      robotsText: 'User-agent: *\nAllow: /',
      robotsFetchedAt: expect.any(Date),
    });
    await expect(repository.finalize(run.id, workspace.id, site.id)).resolves.toBe(true);
    expect(
      await database.prisma.crawlRun.findUniqueOrThrow({
        where: { id: run.id },
        select: { status: true },
      }),
    ).toEqual({ status: 'COMPLETED' });
  });

  it('keeps finalization append-only and suppresses removals for partial coverage', async () => {
    const { workspace, site } = await createTenant('partial-comparison');
    const baseline = await database.prisma.crawlRun.create({
      data: {
        workspaceId: workspace.id,
        siteId: site.id,
        status: 'COMPLETED',
        startedAt: new Date('2026-07-24T10:00:00.000Z'),
        finishedAt: new Date('2026-07-24T10:01:00.000Z'),
        createdAt: new Date('2026-07-24T10:00:00.000Z'),
      },
    });
    const page = await database.prisma.page.create({
      data: {
        workspaceId: workspace.id,
        siteId: site.id,
        url: `${site.baseUrl}old`,
        normalizedUrl: `${site.baseUrl}old`,
        path: '/old',
      },
    });
    await database.prisma.pageSnapshot.create({
      data: {
        workspaceId: workspace.id,
        siteId: site.id,
        pageId: page.id,
        crawlRunId: baseline.id,
        fetchedUrl: page.url,
        finalUrl: page.url,
        httpStatus: 200,
        contentType: 'text/html',
        crawlDepth: 0,
        discoverySource: 'ROOT',
        robotsAllowed: true,
        isIndexable: true,
        contentHash: 'a'.repeat(64),
        seoHash: 'b'.repeat(64),
      },
    });
    await repository.finalize(baseline.id, workspace.id, site.id);

    const current = await database.prisma.crawlRun.create({
      data: {
        workspaceId: workspace.id,
        siteId: site.id,
        status: 'RUNNING',
        startedAt: new Date('2026-07-24T11:00:00.000Z'),
        createdAt: new Date('2026-07-24T11:00:00.000Z'),
      },
    });
    await repository.discover(current.id, workspace.id, site.id, [], 'User-agent: *\nAllow: /', [
      'SITEMAP_INCOMPLETE',
    ]);

    await expect(repository.finalize(current.id, workspace.id, site.id)).resolves.toBe(true);
    await expect(repository.finalize(current.id, workspace.id, site.id)).resolves.toBe(true);

    expect(
      await database.prisma.crawlRunSummary.findUniqueOrThrow({
        where: { crawlRunId: current.id },
        select: {
          comparisonState: true,
          removalsSuppressed: true,
          removedPages: true,
          coverageIssues: true,
        },
      }),
    ).toEqual({
      comparisonState: 'PARTIAL',
      removalsSuppressed: true,
      removedPages: 0,
      coverageIssues: ['SITEMAP_INCOMPLETE'],
    });
    expect(
      await database.prisma.crawlRunChange.count({
        where: { crawlRunId: current.id },
      }),
    ).toBe(0);
    expect(
      await database.prisma.page.findUniqueOrThrow({
        where: { id: page.id },
        select: { removedAt: true },
      }),
    ).toEqual({ removedAt: null });
  });

  it('persists a complete full-run diff and never compares a non-full run', async () => {
    const { workspace, site } = await createTenant('complete-comparison');
    const baseline = await database.prisma.crawlRun.create({
      data: {
        workspaceId: workspace.id,
        siteId: site.id,
        status: 'COMPLETED',
        startedAt: new Date('2026-07-24T10:00:00.000Z'),
        finishedAt: new Date('2026-07-24T10:01:00.000Z'),
        createdAt: new Date('2026-07-24T10:00:00.000Z'),
      },
    });
    const [keptPage, removedPage] = await Promise.all([
      database.prisma.page.create({
        data: {
          workspaceId: workspace.id,
          siteId: site.id,
          url: `${site.baseUrl}kept`,
          normalizedUrl: `${site.baseUrl}kept`,
          path: '/kept',
        },
      }),
      database.prisma.page.create({
        data: {
          workspaceId: workspace.id,
          siteId: site.id,
          url: `${site.baseUrl}removed`,
          normalizedUrl: `${site.baseUrl}removed`,
          path: '/removed',
        },
      }),
    ]);
    await database.prisma.pageSnapshot.createMany({
      data: [keptPage, removedPage].map((page) => ({
        workspaceId: workspace.id,
        siteId: site.id,
        pageId: page.id,
        crawlRunId: baseline.id,
        fetchedUrl: page.url,
        finalUrl: page.url,
        httpStatus: 200,
        contentType: 'text/html',
        crawlDepth: 0,
        discoverySource: 'LINK' as const,
        robotsAllowed: true,
        metaRobots: ['index'],
        isIndexable: true,
        contentHash: 'a'.repeat(64),
        seoHash: 'b'.repeat(64),
      })),
    });
    await repository.finalize(baseline.id, workspace.id, site.id);

    const current = await database.prisma.crawlRun.create({
      data: {
        workspaceId: workspace.id,
        siteId: site.id,
        status: 'RUNNING',
        startedAt: new Date('2026-07-24T11:00:00.000Z'),
        createdAt: new Date('2026-07-24T11:00:00.000Z'),
      },
    });
    await repository.discover(current.id, workspace.id, site.id, [], 'User-agent: *\nAllow: /');
    await database.prisma.pageSnapshot.create({
      data: {
        workspaceId: workspace.id,
        siteId: site.id,
        pageId: keptPage.id,
        crawlRunId: current.id,
        fetchedUrl: keptPage.url,
        finalUrl: keptPage.url,
        httpStatus: 200,
        contentType: 'text/html',
        crawlDepth: 0,
        discoverySource: 'LINK',
        robotsAllowed: false,
        metaRobots: ['index'],
        isIndexable: false,
        contentHash: 'a'.repeat(64),
        seoHash: 'b'.repeat(64),
      },
    });

    await expect(repository.finalize(current.id, workspace.id, site.id)).resolves.toBe(true);
    expect(
      await database.prisma.crawlRunSummary.findUniqueOrThrow({
        where: { crawlRunId: current.id },
        select: {
          baselineCrawlRunId: true,
          comparisonState: true,
          removalsSuppressed: true,
          removedPages: true,
          changedPages: true,
        },
      }),
    ).toEqual({
      baselineCrawlRunId: baseline.id,
      comparisonState: 'COMPLETE',
      removalsSuppressed: false,
      removedPages: 1,
      changedPages: 1,
    });
    const robotsChange = await database.prisma.crawlRunChange.findFirstOrThrow({
      where: { crawlRunId: current.id, pageId: keptPage.id },
      select: { codes: true, changes: true },
    });
    expect(robotsChange.codes).toEqual(
      expect.arrayContaining(['INDEXABILITY_CHANGED', 'ROBOTS_CHANGED']),
    );
    expect(robotsChange.changes).toEqual(
      expect.arrayContaining([
        {
          code: 'ROBOTS_CHANGED',
          before: ['robotsAllowed=true', 'metaRobots=["index"]', 'xRobotsTag=[]'],
          after: ['robotsAllowed=false', 'metaRobots=["index"]', 'xRobotsTag=[]'],
        },
      ]),
    );

    const nonFull = await database.prisma.crawlRun.create({
      data: {
        workspaceId: workspace.id,
        siteId: site.id,
        status: 'RUNNING',
        isFullCrawl: false,
        startedAt: new Date('2026-07-24T12:00:00.000Z'),
        createdAt: new Date('2026-07-24T12:00:00.000Z'),
      },
    });
    await repository.discover(nonFull.id, workspace.id, site.id, [], 'User-agent: *\nAllow: /');
    await expect(repository.finalize(nonFull.id, workspace.id, site.id)).resolves.toBe(true);
    expect(
      await database.prisma.crawlRunSummary.findUniqueOrThrow({
        where: { crawlRunId: nonFull.id },
        select: {
          baselineCrawlRunId: true,
          comparisonState: true,
          addedPages: true,
          removedPages: true,
          changedPages: true,
        },
      }),
    ).toEqual({
      baselineCrawlRunId: null,
      comparisonState: 'NO_BASELINE',
      addedPages: 0,
      removedPages: 0,
      changedPages: 0,
    });
    expect(await database.prisma.crawlRunChange.count({ where: { crawlRunId: nonFull.id } })).toBe(
      0,
    );
  });
});
