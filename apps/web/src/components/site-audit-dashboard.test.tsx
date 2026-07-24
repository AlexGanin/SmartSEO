import type { SiteDashboard } from '@smart-seo/contracts';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from '@/lib/api-client';
import { renderWithQuery } from '@/test/render';

import { SiteAuditDashboard } from './site-audit-dashboard';

const siteId = '44444444-4444-4444-8444-444444444444';
const run = {
  id: '55555555-5555-4555-8555-555555555555',
  workspaceId: '22222222-2222-4222-8222-222222222222',
  siteId,
  trigger: 'MANUAL' as const,
  status: 'COMPLETED' as const,
  startedAt: '2026-07-24T08:00:00+00:00',
  finishedAt: '2026-07-24T08:02:00+00:00',
  discoveredCount: 12,
  queuedCount: 0,
  processedCount: 12,
  successCount: 11,
  errorCount: 1,
  skippedCount: 0,
  limitReached: false,
  errorCode: null,
  errorMessage: null,
  createdAt: '2026-07-24T08:00:00+00:00',
};
const dashboard: SiteDashboard = {
  site: { id: siteId, name: 'Основной сайт', baseUrl: 'https://example.ru/', status: 'ACTIVE' },
  timezone: 'Europe/Moscow',
  activeRun: null,
  lastRun: run,
  lastCompletedRun: run,
  summary: {
    crawlRunId: run.id,
    baselineCrawlRunId: null,
    comparisonState: 'NO_BASELINE',
    removalsSuppressed: false,
    coverageIssues: [],
    knownPages: 12,
    indexablePages: 8,
    http2xx: 9,
    http3xx: 1,
    http4xx: 1,
    http5xx: 0,
    fetchErrors: 1,
    noindexPages: 2,
    robotsBlockedPages: 1,
    canonicalToOtherPages: 1,
    addedPages: 3,
    removedPages: 0,
    changedPages: 2,
    createdAt: '2026-07-24T08:02:00+00:00',
  },
  schedule: {
    status: 'ACTIVE',
    cron: '0 3 * * *',
    timezone: 'Europe/Moscow',
    revision: 1,
    registeredRevision: 1,
    registeredAt: '2026-07-24T08:03:00+00:00',
    nextRunAt: '2026-07-25T00:00:00+00:00',
    errorCode: null,
  },
  futureStages: { searchIntegrations: 'STAGE_4', indexing: 'STAGE_4', rankings: 'STAGE_4' },
};

describe('SiteAuditDashboard', () => {
  afterEach(() => vi.restoreAllMocks());

  it('показывает реальные метрики, текстовые статусы и честные Stage 4 placeholders', async () => {
    vi.spyOn(api, 'dashboard').mockResolvedValue(dashboard);
    vi.spyOn(api, 'site').mockResolvedValue({
      ...dashboard.site,
      workspaceId: '22222222-2222-4222-8222-222222222222',
      projectId: '33333333-3333-4333-8333-333333333333',
      normalizedHost: 'example.ru',
      defaultScheme: 'HTTPS',
      createdAt: run.createdAt,
      updatedAt: run.createdAt,
    });
    vi.spyOn(api, 'crawlRuns').mockResolvedValue({
      items: [run],
      pageInfo: { hasNextPage: false, nextCursor: null },
    });
    vi.spyOn(api, 'pages').mockResolvedValue({
      items: [],
      pageInfo: { hasNextPage: false, nextCursor: null },
    });
    renderWithQuery(<SiteAuditDashboard siteId={siteId} />);

    expect(await screen.findByText('Основной сайт')).toBeInTheDocument();
    expect(screen.getAllByText('12').length).toBeGreaterThan(0);
    expect(screen.getByText('Технически индексируемые')).toBeInTheDocument();
    expect(screen.getAllByText('Интеграция будет доступна на следующих этапах.')).toHaveLength(3);
    expect(screen.getByText('Активных фоновых заданий нет.')).toBeInTheDocument();
  });

  it('показывает empty state без выдуманных показателей', async () => {
    vi.spyOn(api, 'dashboard').mockResolvedValue({
      ...dashboard,
      summary: null,
      lastRun: null,
      lastCompletedRun: null,
    });
    vi.spyOn(api, 'site').mockResolvedValue({
      ...dashboard.site,
      workspaceId: '22222222-2222-4222-8222-222222222222',
      projectId: '33333333-3333-4333-8333-333333333333',
      normalizedHost: 'example.ru',
      defaultScheme: 'HTTPS',
      createdAt: run.createdAt,
      updatedAt: run.createdAt,
    });
    vi.spyOn(api, 'crawlRuns').mockResolvedValue({
      items: [],
      pageInfo: { hasNextPage: false, nextCursor: null },
    });
    vi.spyOn(api, 'pages').mockResolvedValue({
      items: [],
      pageInfo: { hasNextPage: false, nextCursor: null },
    });
    renderWithQuery(<SiteAuditDashboard siteId={siteId} />);
    expect(await screen.findByText('Данных аудита пока нет')).toBeInTheDocument();
  });
});
