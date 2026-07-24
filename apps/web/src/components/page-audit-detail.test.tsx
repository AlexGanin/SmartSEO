import type { PageDetailView, PageSnapshotHistoryItem } from '@smart-seo/contracts';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from '@/lib/api-client';
import { renderWithQuery } from '@/test/render';

import { PageAuditDetail } from './page-audit-detail';

const siteId = '44444444-4444-4444-8444-444444444444';
const pageId = '55555555-5555-4555-8555-555555555555';
const snapshot: PageSnapshotHistoryItem = {
  id: '66666666-6666-4666-8666-666666666666',
  workspaceId: '22222222-2222-4222-8222-222222222222',
  siteId,
  pageId,
  crawlRunId: '77777777-7777-4777-8777-777777777777',
  fetchedUrl: 'https://example.ru/a?text=%3Cscript%3E',
  finalUrl: 'https://example.ru/a',
  httpStatus: 200,
  contentType: 'text/html',
  responseTimeMs: 125,
  sizeBytes: 2048,
  redirectChain: [{ status: 301, url: 'https://example.ru/a' }],
  title: '<script>alert(1)</script>',
  description: 'Описание',
  h1: ['Заголовок'],
  canonicalUrl: 'https://example.ru/a',
  metaRobots: ['index', 'follow'],
  xRobotsTag: [],
  language: 'ru',
  wordCount: 150,
  internalLinksCount: 4,
  externalLinksCount: 1,
  crawlDepth: 2,
  discoverySource: 'LINK',
  robotsAllowed: true,
  isIndexable: true,
  indexabilityReasons: [],
  contentHash: 'a'.repeat(64),
  seoHash: 'b'.repeat(64),
  fetchErrorCode: null,
  fetchErrorMessage: null,
  createdAt: '2026-07-24T08:00:00+00:00',
  runStatus: 'COMPLETED',
  runTrigger: 'MANUAL',
};
const detail: PageDetailView = {
  page: {
    id: pageId,
    workspaceId: snapshot.workspaceId,
    siteId,
    url: 'https://example.ru/a',
    normalizedUrl: 'https://example.ru/a',
    path: '/a',
    firstDiscoveredAt: snapshot.createdAt,
    lastDiscoveredAt: snapshot.createdAt,
    lastCheckedAt: snapshot.createdAt,
    removedAt: null,
  },
  latestAttempt: snapshot,
  latestSuccessful: snapshot,
  previousSuccessful: {
    ...snapshot,
    id: '88888888-8888-4888-8888-888888888888',
    title: 'Старый title',
  },
  changeCodes: ['TITLE_CHANGED', 'SEO_CHANGED'],
};

describe('PageAuditDetail', () => {
  afterEach(() => vi.restoreAllMocks());

  it('показывает snapshot, редиректы, историю и change indicators как безопасный текст', async () => {
    vi.spyOn(api, 'pageDetail').mockResolvedValue(detail);
    vi.spyOn(api, 'pageSnapshots').mockResolvedValue({
      items: [snapshot],
      pageInfo: { hasNextPage: false, nextCursor: null },
    });
    renderWithQuery(<PageAuditDetail pageId={pageId} siteId={siteId} />);

    expect(await screen.findByText('<script>alert(1)</script>')).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
    expect(screen.getByText('Изменился title')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'История снимков страницы' })).toBeInTheDocument();
    expect(screen.getByText(/301 → https:\/\/example.ru\/a/)).toBeInTheDocument();
  });
});
