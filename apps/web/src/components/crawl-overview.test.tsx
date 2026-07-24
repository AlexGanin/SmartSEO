import type { CrawlRunView, PageAuditListItem } from '@smart-seo/contracts';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError, api } from '@/lib/api-client';
import { ownerAuth, renderWithQuery } from '@/test/render';

import { CrawlOverview } from './crawl-overview';

const siteId = '44444444-4444-4444-8444-444444444444';
const runId = '55555555-5555-4555-8555-555555555555';

function connection<T>(items: T[]) {
  return { items, pageInfo: { hasNextPage: false, nextCursor: null } };
}

function makeRun(overrides: Partial<CrawlRunView> = {}): CrawlRunView {
  return {
    id: runId,
    workspaceId: ownerAuth.workspaces[0]?.id ?? '',
    siteId,
    trigger: 'MANUAL',
    status: 'RUNNING',
    startedAt: '2026-07-24T08:01:00+00:00',
    finishedAt: null,
    discoveredCount: 12,
    queuedCount: 4,
    processedCount: 8,
    successCount: 7,
    errorCount: 1,
    skippedCount: 0,
    limitReached: false,
    errorCode: null,
    errorMessage: null,
    createdAt: '2026-07-24T08:00:00+00:00',
    ...overrides,
  };
}

function makePage(): PageAuditListItem {
  return {
    id: '66666666-6666-4666-8666-666666666666',
    workspaceId: ownerAuth.workspaces[0]?.id ?? '',
    siteId,
    url: 'https://example.ru/catalog/a-very-long-page-address',
    normalizedUrl: 'https://example.ru/catalog/a-very-long-page-address',
    path: '/catalog/a-very-long-page-address',
    firstDiscoveredAt: '2026-07-24T08:01:00+00:00',
    lastDiscoveredAt: '2026-07-24T08:02:00+00:00',
    removedAt: null,
    latestSnapshotId: null,
    latestCrawlRunId: null,
    httpStatus: null,
    httpStatusGroup: null,
    title: null,
    isIndexable: null,
    indexabilityReasons: [],
    discoverySource: null,
    canonicalUrl: null,
    canonicalToOther: false,
    robotsAllowed: null,
    hasNoindex: false,
    hasFetchError: false,
    fetchErrorCode: null,
    lastCheckedAt: '2026-07-24T08:02:00+00:00',
  };
}

describe('CrawlOverview', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('запускает первый обход и показывает empty state', async () => {
    vi.spyOn(api, 'crawlRuns').mockResolvedValue(connection([]));
    vi.spyOn(api, 'pages').mockResolvedValue(connection([]));
    vi.spyOn(api, 'startCrawl').mockResolvedValue({ crawlRunId: runId, reused: false });

    renderWithQuery(<CrawlOverview role="OWNER" siteId={siteId} />);

    expect(await screen.findByText(/Сканирований пока нет/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Запустить сканирование' }));

    await waitFor(() => expect(api.startCrawl).toHaveBeenCalledWith(siteId));
  });

  it('восстанавливает active run и опрашивает API только пока он активен', async () => {
    const crawlRuns = vi
      .spyOn(api, 'crawlRuns')
      .mockResolvedValueOnce(connection([makeRun()]))
      .mockResolvedValue(connection([makeRun({ status: 'COMPLETED' })]));
    vi.spyOn(api, 'pages').mockResolvedValue(connection([makePage()]));

    renderWithQuery(<CrawlOverview pollIntervalMs={100} role="OWNER" siteId={siteId} />);

    expect(await screen.findByText('Выполняется (RUNNING)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Запустить сканирование' })).toBeDisabled();
    expect(await screen.findByText('Завершено (COMPLETED)')).toBeInTheDocument();

    const terminalCallCount = crawlRuns.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(crawlRuns).toHaveBeenCalledTimes(terminalCallCount);
  });

  it('отменяет активный обход для владельца', async () => {
    vi.spyOn(api, 'crawlRuns').mockResolvedValue(connection([makeRun()]));
    vi.spyOn(api, 'pages').mockResolvedValue(connection([]));
    vi.spyOn(api, 'cancelCrawl').mockResolvedValue(makeRun({ status: 'CANCELLING' }));

    renderWithQuery(<CrawlOverview role="OWNER" siteId={siteId} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Отменить сканирование' }));

    await waitFor(() => expect(api.cancelCrawl).toHaveBeenCalledWith(runId));
  });

  it('показывает безопасную ошибку запуска', async () => {
    vi.spyOn(api, 'crawlRuns').mockResolvedValue(connection([]));
    vi.spyOn(api, 'pages').mockResolvedValue(connection([]));
    vi.spyOn(api, 'startCrawl').mockRejectedValue(
      new ApiClientError('Сканирование уже выполняется', 'CRAWL_ALREADY_ACTIVE', 409),
    );

    renderWithQuery(<CrawlOverview role="OWNER" siteId={siteId} />);
    await screen.findByText(/Сканирований пока нет/);
    fireEvent.click(screen.getByRole('button', { name: 'Запустить сканирование' }));

    await waitFor(() => expect(api.startCrawl).toHaveBeenCalledWith(siteId));
    expect(await screen.findByRole('alert')).toHaveTextContent('Сканирование уже выполняется');
  });

  it('после перезагрузки получает завершённый run и страницы с API', async () => {
    vi.spyOn(api, 'crawlRuns').mockResolvedValue(
      connection([
        makeRun({
          status: 'COMPLETED',
          finishedAt: '2026-07-24T08:05:00+00:00',
          queuedCount: 0,
          processedCount: 12,
          successCount: 11,
        }),
      ]),
    );
    vi.spyOn(api, 'pages').mockResolvedValue(connection([makePage()]));

    renderWithQuery(<CrawlOverview role="OWNER" siteId={siteId} />);

    expect(await screen.findByText('Завершено (COMPLETED)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Запустить сканирование' })).toBeEnabled();
    expect(
      await screen.findByRole('link', {
        name: /https:\/\/example\.ru\/catalog\/a-very-long-page-address/,
      }),
    ).toHaveAttribute('title', 'https://example.ru/catalog/a-very-long-page-address');
  });

  it('оставляет MEMBER в режиме просмотра без mutation controls', async () => {
    vi.spyOn(api, 'crawlRuns').mockResolvedValue(connection([makeRun()]));
    vi.spyOn(api, 'pages').mockResolvedValue(connection([]));

    renderWithQuery(<CrawlOverview role="MEMBER" siteId={siteId} />);

    expect(await screen.findByText(/Только владелец или администратор/)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Запустить сканирование' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Отменить сканирование' })).not.toBeInTheDocument();
  });
});
