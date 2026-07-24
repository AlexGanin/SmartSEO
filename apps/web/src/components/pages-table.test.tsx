import type { PageAuditListItem } from '@smart-seo/contracts';
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from '@/lib/api-client';
import { ownerAuth, renderWithQuery } from '@/test/render';

import { PagesTable, parsePagesUrl } from './pages-table';

const replace = vi.fn();
let currentParams = new URLSearchParams();
vi.mock('next/navigation', () => ({
  usePathname: () => '/sites/44444444-4444-4444-8444-444444444444/pages',
  useRouter: () => ({ replace }),
  useSearchParams: () => currentParams,
}));

const siteId = '44444444-4444-4444-8444-444444444444';
const item: PageAuditListItem = {
  id: '55555555-5555-4555-8555-555555555555',
  workspaceId: ownerAuth.workspaces[0]?.id ?? '',
  siteId,
  url: 'https://example.ru/catalog/very-long-address',
  normalizedUrl: 'https://example.ru/catalog/very-long-address',
  path: '/catalog/very-long-address',
  firstDiscoveredAt: '2026-07-24T08:00:00+00:00',
  lastDiscoveredAt: '2026-07-24T08:01:00+00:00',
  removedAt: null,
  latestSnapshotId: '66666666-6666-4666-8666-666666666666',
  latestCrawlRunId: '77777777-7777-4777-8777-777777777777',
  httpStatus: 200,
  httpStatusGroup: '2xx',
  title: 'Каталог',
  isIndexable: true,
  indexabilityReasons: [],
  discoverySource: 'SITEMAP',
  canonicalUrl: 'https://example.ru/catalog/very-long-address',
  canonicalToOther: false,
  robotsAllowed: true,
  hasNoindex: false,
  hasFetchError: false,
  fetchErrorCode: null,
  lastCheckedAt: '2026-07-24T08:01:00+00:00',
};

describe('parsePagesUrl', () => {
  afterEach(() => {
    currentParams = new URLSearchParams();
    replace.mockReset();
    vi.restoreAllMocks();
  });
  it('валидирует фильтры, cursor и набор колонок из URL', () => {
    const result = parsePagesUrl(
      new URLSearchParams(
        'search=%2Fcatalog&httpStatusGroup=4xx&isIndexable=false&sort=url&order=asc&limit=25&cursor=opaque_1&columns=url,httpStatus,url,unknown',
      ),
    );
    expect(result.query).toMatchObject({
      search: '/catalog',
      httpStatusGroup: '4xx',
      isIndexable: false,
      sort: 'url',
      order: 'asc',
      limit: 25,
      cursor: 'opaque_1',
    });
    expect(result.visible).toEqual(['url', 'httpStatus']);
  });

  it('заменяет некорректные значения безопасными defaults', () => {
    const result = parsePagesUrl(new URLSearchParams('limit=9999&order=hacked&columns=unknown'));
    expect(result.query).toMatchObject({ limit: 50, sort: 'lastCheckedAt', order: 'desc' });
    expect(result.visible).toContain('url');
  });

  it('рендерит доступную таблицу и cursor pagination без загрузки всех страниц', async () => {
    vi.spyOn(api, 'site').mockResolvedValue({
      id: siteId,
      workspaceId: item.workspaceId,
      projectId: '33333333-3333-4333-8333-333333333333',
      name: 'Сайт',
      baseUrl: 'https://example.ru/',
      normalizedHost: 'example.ru',
      status: 'ACTIVE',
      defaultScheme: 'HTTPS',
      createdAt: item.firstDiscoveredAt,
      updatedAt: item.firstDiscoveredAt,
    });
    vi.spyOn(api, 'auditPages').mockResolvedValue({
      items: [item],
      pageInfo: { hasNextPage: true, nextCursor: 'next_cursor' },
    });
    renderWithQuery(<PagesTable siteId={siteId} />);

    expect(
      await screen.findByRole('table', { name: 'Известные страницы сайта' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'URL' })).toBeInTheDocument();
    expect(screen.getByText('Индексируема')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
    expect(replace).toHaveBeenCalledWith(expect.stringContaining('cursor=next_cursor'), {
      scroll: false,
    });
    expect(api.auditPages).toHaveBeenCalledWith(siteId, expect.objectContaining({ limit: 50 }));
  });

  it('показывает empty state', async () => {
    vi.spyOn(api, 'site').mockRejectedValue(new Error('unused'));
    vi.spyOn(api, 'auditPages').mockResolvedValue({
      items: [],
      pageInfo: { hasNextPage: false, nextCursor: null },
    });
    renderWithQuery(<PagesTable siteId={siteId} />);
    expect(await screen.findByText('Страницы не найдены')).toBeInTheDocument();
  });
});
