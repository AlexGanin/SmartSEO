import { randomUUID } from 'node:crypto';

import { createPrismaClient, type PrismaClientHandle } from '@smart-seo/database';

import { CrawlRepository } from '../src/crawl/crawl.repository.js';
import { WorkerDatabaseService } from '../src/database/database.service.js';

const databaseUrl = process.env['TEST_DATABASE_URL'];
const integration = databaseUrl === undefined ? describe.skip : describe;

integration('Stage 2 PostgreSQL crawler invariants', () => {
  let database: PrismaClientHandle;
  let repository: CrawlRepository;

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
});
