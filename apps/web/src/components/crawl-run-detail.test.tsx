import type {
  CrawlRunChangesResponse,
  CrawlRunDetail as CrawlRunDetailView,
} from '@smart-seo/contracts';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from '@/lib/api-client';
import { renderWithQuery } from '@/test/render';

import { CrawlRunDetail } from './crawl-run-detail';

const siteId = '44444444-4444-4444-8444-444444444444';
const crawlRunId = '55555555-5555-4555-8555-555555555555';
const detail: CrawlRunDetailView = {
  run: {
    id: crawlRunId,
    workspaceId: '22222222-2222-4222-8222-222222222222',
    siteId,
    trigger: 'MANUAL',
    status: 'COMPLETED',
    startedAt: '2026-07-24T08:00:00+00:00',
    finishedAt: '2026-07-24T08:02:00+00:00',
    discoveredCount: 10,
    queuedCount: 0,
    processedCount: 10,
    successCount: 9,
    errorCount: 1,
    skippedCount: 0,
    limitReached: false,
    errorCode: null,
    errorMessage: null,
    createdAt: '2026-07-24T08:00:00+00:00',
  },
  durationMs: 120_000,
  progressPercent: 100,
  errors: [{ code: 'FETCH_TIMEOUT', count: 1 }],
  skips: [],
  summary: null,
  comparisonAvailable: true,
  comparisonState: 'COMPLETE',
  baselineCrawlRunId: '66666666-6666-4666-8666-666666666666',
};
const changes: CrawlRunChangesResponse = {
  state: 'COMPLETE',
  baselineCrawlRunId: detail.baselineCrawlRunId,
  removalsSuppressed: false,
  coverageIssues: [],
  items: [
    {
      id: '77777777-7777-4777-8777-777777777777',
      pageId: '88888888-8888-4888-8888-888888888888',
      url: 'https://example.ru/catalog/changed',
      codes: ['TITLE_CHANGED', 'SEO_CHANGED'],
      changes: [
        { code: 'TITLE_CHANGED', before: 'Старый title', after: 'Новый title' },
        { code: 'SEO_CHANGED', before: 'old', after: 'new' },
      ],
      beforeSnapshotId: '99999999-9999-4999-8999-999999999999',
      afterSnapshotId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      createdAt: '2026-07-24T08:02:00+00:00',
    },
  ],
  pageInfo: { hasNextPage: false, nextCursor: null },
};

describe('CrawlRunDetail', () => {
  afterEach(() => vi.restoreAllMocks());

  it('показывает прогресс, диагностику, baseline и типизированные изменения', async () => {
    vi.spyOn(api, 'crawlRunDetail').mockResolvedValue(detail);
    vi.spyOn(api, 'crawlRunChanges').mockResolvedValue(changes);
    renderWithQuery(<CrawlRunDetail crawlRunId={crawlRunId} siteId={siteId} />);

    expect(await screen.findByRole('progressbar', { name: 'Прогресс сканирования' })).toHaveValue(
      100,
    );
    expect((await screen.findAllByText('Изменился title')).length).toBeGreaterThan(0);
    expect(screen.getByText('FETCH_TIMEOUT')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть базовый запуск' })).toHaveAttribute(
      'href',
      `/sites/${siteId}/crawls/${detail.baselineCrawlRunId}`,
    );
  });

  it('явно сообщает, когда сравнение недоступно', async () => {
    const changesRequest = vi.spyOn(api, 'crawlRunChanges');
    vi.spyOn(api, 'crawlRunDetail').mockResolvedValue({
      ...detail,
      comparisonAvailable: false,
      comparisonState: 'NO_BASELINE',
      baselineCrawlRunId: null,
    });
    renderWithQuery(<CrawlRunDetail crawlRunId={crawlRunId} siteId={siteId} />);
    expect(
      await screen.findByText(/Baseline — только предыдущий завершённый полный обход/),
    ).toBeInTheDocument();
    expect(changesRequest).not.toHaveBeenCalled();
  });
});
