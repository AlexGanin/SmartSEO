import { randomUUID } from 'node:crypto';

import {
  createPrismaClient,
  type SmartSeoPrismaClient,
} from '../../packages/database/src/index.ts';

async function seedAuditFixture(database: SmartSeoPrismaClient, siteId: string) {
  const site = await database.site.findUniqueOrThrow({ where: { id: siteId } });
  const baselineRunId = randomUUID();
  const currentRunId = randomUUID();
  const changedPageId = randomUUID();
  const removedPageId = randomUUID();
  const addedPageId = randomUUID();
  const baselineChangedSnapshotId = randomUUID();
  const baselineRemovedSnapshotId = randomUUID();
  const currentChangedSnapshotId = randomUUID();
  const currentAddedSnapshotId = randomUUID();
  const baselineStartedAt = new Date('2026-07-24T08:00:00.000Z');
  const baselineFinishedAt = new Date('2026-07-24T08:02:00.000Z');
  const currentStartedAt = new Date('2026-07-24T09:00:00.000Z');
  const currentFinishedAt = new Date('2026-07-24T09:03:00.000Z');
  const changedUrl = new URL('changed', site.baseUrl).toString();
  const removedUrl = new URL('removed', site.baseUrl).toString();
  const addedUrl = new URL('added', site.baseUrl).toString();

  await database.$transaction(async (transaction) => {
    await transaction.crawlRun.createMany({
      data: [
        {
          id: baselineRunId,
          workspaceId: site.workspaceId,
          siteId,
          trigger: 'MANUAL',
          status: 'COMPLETED',
          startedAt: baselineStartedAt,
          finishedAt: baselineFinishedAt,
          discoveredCount: 2,
          processedCount: 2,
          successCount: 2,
          isFullCrawl: true,
          coverageIssues: [],
          createdAt: baselineStartedAt,
        },
        {
          id: currentRunId,
          workspaceId: site.workspaceId,
          siteId,
          trigger: 'MANUAL',
          status: 'COMPLETED',
          startedAt: currentStartedAt,
          finishedAt: currentFinishedAt,
          discoveredCount: 2,
          processedCount: 2,
          successCount: 2,
          isFullCrawl: true,
          coverageIssues: [],
          createdAt: currentStartedAt,
        },
      ],
    });
    await transaction.page.createMany({
      data: [
        {
          id: changedPageId,
          workspaceId: site.workspaceId,
          siteId,
          url: changedUrl,
          normalizedUrl: changedUrl,
          path: '/changed',
          firstDiscoveredAt: baselineStartedAt,
          lastDiscoveredAt: currentFinishedAt,
          lastCheckedAt: currentFinishedAt,
        },
        {
          id: removedPageId,
          workspaceId: site.workspaceId,
          siteId,
          url: removedUrl,
          normalizedUrl: removedUrl,
          path: '/removed',
          firstDiscoveredAt: baselineStartedAt,
          lastDiscoveredAt: baselineFinishedAt,
          lastCheckedAt: baselineFinishedAt,
          removedAt: currentFinishedAt,
        },
        {
          id: addedPageId,
          workspaceId: site.workspaceId,
          siteId,
          url: addedUrl,
          normalizedUrl: addedUrl,
          path: '/added',
          firstDiscoveredAt: currentStartedAt,
          lastDiscoveredAt: currentFinishedAt,
          lastCheckedAt: currentFinishedAt,
        },
      ],
    });
    await transaction.pageSnapshot.createMany({
      data: [
        {
          id: baselineChangedSnapshotId,
          workspaceId: site.workspaceId,
          siteId,
          pageId: changedPageId,
          crawlRunId: baselineRunId,
          fetchedUrl: changedUrl,
          finalUrl: changedUrl,
          httpStatus: 200,
          contentType: 'text/html',
          responseTimeMs: 80,
          sizeBytes: 1024,
          title: 'Старый title',
          description: 'Старое описание',
          h1: ['Старый H1'],
          canonicalUrl: changedUrl,
          metaRobots: ['index', 'follow'],
          xRobotsTag: [],
          language: 'ru',
          wordCount: 100,
          internalLinksCount: 1,
          crawlDepth: 1,
          discoverySource: 'LINK',
          robotsAllowed: true,
          isIndexable: true,
          indexabilityReasons: [],
          contentHash: 'a'.repeat(64),
          seoHash: 'b'.repeat(64),
          createdAt: baselineFinishedAt,
        },
        {
          id: baselineRemovedSnapshotId,
          workspaceId: site.workspaceId,
          siteId,
          pageId: removedPageId,
          crawlRunId: baselineRunId,
          fetchedUrl: removedUrl,
          finalUrl: removedUrl,
          httpStatus: 200,
          contentType: 'text/html',
          title: 'Удалённая страница',
          h1: ['Удалённая страница'],
          metaRobots: ['index', 'follow'],
          xRobotsTag: [],
          crawlDepth: 1,
          discoverySource: 'LINK',
          robotsAllowed: true,
          isIndexable: true,
          indexabilityReasons: [],
          contentHash: 'c'.repeat(64),
          seoHash: 'd'.repeat(64),
          createdAt: baselineFinishedAt,
        },
        {
          id: currentChangedSnapshotId,
          workspaceId: site.workspaceId,
          siteId,
          pageId: changedPageId,
          crawlRunId: currentRunId,
          fetchedUrl: changedUrl,
          finalUrl: changedUrl,
          httpStatus: 200,
          contentType: 'text/html',
          responseTimeMs: 90,
          sizeBytes: 1200,
          title: 'Новый title',
          description: 'Новое описание',
          h1: ['Новый H1'],
          canonicalUrl: changedUrl,
          metaRobots: ['index', 'follow'],
          xRobotsTag: [],
          language: 'ru',
          wordCount: 120,
          internalLinksCount: 2,
          crawlDepth: 1,
          discoverySource: 'LINK',
          robotsAllowed: true,
          isIndexable: true,
          indexabilityReasons: [],
          contentHash: 'e'.repeat(64),
          seoHash: 'f'.repeat(64),
          createdAt: currentFinishedAt,
        },
        {
          id: currentAddedSnapshotId,
          workspaceId: site.workspaceId,
          siteId,
          pageId: addedPageId,
          crawlRunId: currentRunId,
          fetchedUrl: addedUrl,
          finalUrl: addedUrl,
          httpStatus: 201,
          contentType: 'text/html',
          title: 'Новая страница',
          h1: ['Новая страница'],
          metaRobots: ['index', 'follow'],
          xRobotsTag: [],
          crawlDepth: 1,
          discoverySource: 'SITEMAP',
          robotsAllowed: true,
          isIndexable: true,
          indexabilityReasons: [],
          contentHash: '1'.repeat(64),
          seoHash: '2'.repeat(64),
          createdAt: currentFinishedAt,
        },
      ],
    });
    await transaction.pageAuditState.createMany({
      data: [
        {
          pageId: changedPageId,
          workspaceId: site.workspaceId,
          siteId,
          latestSnapshotId: currentChangedSnapshotId,
          latestSuccessfulSnapshotId: currentChangedSnapshotId,
          latestCrawlRunId: currentRunId,
          httpStatus: 200,
          title: 'Новый title',
          isIndexable: true,
          indexabilityReasons: [],
          discoverySource: 'LINK',
          canonicalUrl: changedUrl,
          robotsAllowed: true,
          lastCheckedAt: currentFinishedAt,
        },
        {
          pageId: removedPageId,
          workspaceId: site.workspaceId,
          siteId,
          latestSnapshotId: baselineRemovedSnapshotId,
          latestSuccessfulSnapshotId: baselineRemovedSnapshotId,
          latestCrawlRunId: baselineRunId,
          httpStatus: 200,
          title: 'Удалённая страница',
          isIndexable: true,
          indexabilityReasons: [],
          discoverySource: 'LINK',
          robotsAllowed: true,
          lastCheckedAt: baselineFinishedAt,
        },
        {
          pageId: addedPageId,
          workspaceId: site.workspaceId,
          siteId,
          latestSnapshotId: currentAddedSnapshotId,
          latestSuccessfulSnapshotId: currentAddedSnapshotId,
          latestCrawlRunId: currentRunId,
          httpStatus: 201,
          title: 'Новая страница',
          isIndexable: true,
          indexabilityReasons: [],
          discoverySource: 'SITEMAP',
          robotsAllowed: true,
          lastCheckedAt: currentFinishedAt,
        },
      ],
    });
    await transaction.crawlRunSummary.createMany({
      data: [
        {
          crawlRunId: baselineRunId,
          workspaceId: site.workspaceId,
          siteId,
          comparisonState: 'NO_BASELINE',
          removalsSuppressed: false,
          coverageIssues: [],
          knownPages: 2,
          indexablePages: 2,
          http2xx: 2,
          addedPages: 2,
          createdAt: baselineFinishedAt,
        },
        {
          crawlRunId: currentRunId,
          workspaceId: site.workspaceId,
          siteId,
          baselineCrawlRunId: baselineRunId,
          comparisonState: 'COMPLETE',
          removalsSuppressed: false,
          coverageIssues: [],
          knownPages: 3,
          indexablePages: 2,
          http2xx: 2,
          addedPages: 1,
          removedPages: 1,
          changedPages: 1,
          createdAt: currentFinishedAt,
        },
      ],
    });
    await transaction.crawlRunChange.createMany({
      data: [
        {
          id: randomUUID(),
          crawlRunId: currentRunId,
          baselineCrawlRunId: baselineRunId,
          workspaceId: site.workspaceId,
          siteId,
          pageId: addedPageId,
          codes: ['ADDED'],
          changes: [],
          afterSnapshotId: currentAddedSnapshotId,
          createdAt: currentFinishedAt,
        },
        {
          id: randomUUID(),
          crawlRunId: currentRunId,
          baselineCrawlRunId: baselineRunId,
          workspaceId: site.workspaceId,
          siteId,
          pageId: removedPageId,
          codes: ['REMOVED'],
          changes: [],
          beforeSnapshotId: baselineRemovedSnapshotId,
          createdAt: currentFinishedAt,
        },
        {
          id: randomUUID(),
          crawlRunId: currentRunId,
          baselineCrawlRunId: baselineRunId,
          workspaceId: site.workspaceId,
          siteId,
          pageId: changedPageId,
          codes: ['TITLE_CHANGED', 'CONTENT_CHANGED', 'SEO_CHANGED'],
          changes: [
            { code: 'TITLE_CHANGED', before: 'Старый title', after: 'Новый title' },
            { code: 'CONTENT_CHANGED', before: 'a'.repeat(64), after: 'e'.repeat(64) },
            { code: 'SEO_CHANGED', before: 'b'.repeat(64), after: 'f'.repeat(64) },
          ],
          beforeSnapshotId: baselineChangedSnapshotId,
          afterSnapshotId: currentChangedSnapshotId,
          createdAt: currentFinishedAt,
        },
      ],
    });
  });

  return { changedPageId, currentRunId };
}

async function main() {
  const databaseUrl = process.env['PLAYWRIGHT_DATABASE_URL'] ?? process.env['TEST_DATABASE_URL'];
  if (!databaseUrl || !new URL(databaseUrl).pathname.includes('test')) {
    throw new Error('Stage 3 E2E requires a disposable test database');
  }
  const [action, siteId] = process.argv.slice(2);
  if (!action || !siteId) throw new Error('Expected action and site id');
  const database = createPrismaClient({
    databaseUrl,
    applicationName: 'smart-seo-stage3-e2e-fixture',
    queryTimeoutMs: 10_000,
  });

  try {
    if (action === 'seed') {
      process.stdout.write(JSON.stringify(await seedAuditFixture(database.prisma, siteId)));
      return;
    }
    if (action === 'settings') {
      const settings = await database.prisma.siteSettings.findUniqueOrThrow({ where: { siteId } });
      process.stdout.write(
        JSON.stringify({
          scheduleCron: settings.scheduleCron,
          scheduleRevision: settings.scheduleRevision,
        }),
      );
      return;
    }
    throw new Error(`Unknown action: ${action}`);
  } finally {
    await database.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
