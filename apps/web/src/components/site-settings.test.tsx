import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SiteSettingsView, SiteView } from '@smart-seo/contracts';
import { api } from '@/lib/api-client';
import { ownerAuth, renderWithQuery } from '@/test/render';

import { SiteSettings } from './site-settings';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/sites/44444444-4444-4444-8444-444444444444/settings',
}));

const site: SiteView = {
  id: '44444444-4444-4444-8444-444444444444',
  workspaceId: ownerAuth.workspaces[0]?.id ?? '',
  projectId: '33333333-3333-4333-8333-333333333333',
  name: 'Основной сайт',
  baseUrl: 'https://example.ru/',
  normalizedHost: 'example.ru',
  status: 'ACTIVE',
  defaultScheme: 'HTTPS',
  createdAt: '2026-07-23T08:00:00+00:00',
  updatedAt: '2026-07-23T08:00:00+00:00',
};
const settings: SiteSettingsView = {
  siteId: site.id,
  workspaceId: site.workspaceId,
  crawlEnabled: true,
  scheduleCron: null,
  maxPages: 10_000,
  maxDepth: 20,
  requestsPerSecond: 2,
  concurrency: 3,
  requestTimeoutMs: 20_000,
  respectRobotsTxt: true,
  followSubdomains: false,
  allowedHosts: ['example.ru'],
  excludedPathPatterns: [],
  ignoredQueryParams: ['utm_*', 'gclid', 'yclid'],
  userAgent: 'SmartSEO/1.0',
  timezone: 'Europe/Moscow',
  scheduleStatus: 'DISABLED',
  scheduleRevision: 0,
  scheduleRegisteredRevision: null,
  scheduleRegisteredAt: null,
  scheduleNextRunAt: null,
  scheduleErrorCode: null,
  updatedAt: '2026-07-23T08:00:00+00:00',
};

describe('SiteSettings', () => {
  afterEach(() => vi.restoreAllMocks());

  it('показывает read-only permission state для VIEWER', async () => {
    const restrictedWorkspaceId = '55555555-5555-4555-8555-555555555555';
    vi.spyOn(api, 'site').mockResolvedValue({ ...site, workspaceId: restrictedWorkspaceId });
    vi.spyOn(api, 'siteSettings').mockResolvedValue({
      ...settings,
      workspaceId: restrictedWorkspaceId,
    });
    renderWithQuery(<SiteSettings siteId={site.id} />, {
      auth: {
        ...ownerAuth,
        workspaces: [
          ownerAuth.workspaces[0] ?? {
            id: '',
            name: '',
            slug: '',
            timezone: 'Europe/Moscow',
            role: 'OWNER',
            createdAt: '2026-07-23T08:00:00+00:00',
            updatedAt: '2026-07-23T08:00:00+00:00',
          },
          {
            id: restrictedWorkspaceId,
            name: 'Чужое пространство',
            slug: 'restricted',
            timezone: 'Europe/Moscow',
            role: 'VIEWER',
            createdAt: '2026-07-23T08:00:00+00:00',
            updatedAt: '2026-07-23T08:00:00+00:00',
          },
        ],
      },
    });
    expect(await screen.findByText('Только просмотр')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Сохранить настройки' })).not.toBeInTheDocument();
  });

  it('сохраняет числа и списки через контракт', async () => {
    vi.spyOn(api, 'site').mockResolvedValue(site);
    vi.spyOn(api, 'siteSettings').mockResolvedValue(settings);
    vi.spyOn(api, 'updateSiteSettings').mockResolvedValue({ ...settings, maxPages: 5000 });
    renderWithQuery(<SiteSettings siteId={site.id} />);
    const maxPages = await screen.findByLabelText('Максимум страниц');
    fireEvent.change(maxPages, { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить настройки' }));
    await waitFor(() =>
      expect(api.updateSiteSettings).toHaveBeenCalledWith(
        site.id,
        expect.objectContaining({ maxPages: 5000, respectRobotsTxt: true }),
      ),
    );
    expect(
      await screen.findByText(/Настройки сохранены и подтверждены сервером/),
    ).toBeInTheDocument();
  });

  it('показывает timezone, следующий запуск и preset расписания', async () => {
    vi.spyOn(api, 'site').mockResolvedValue(site);
    vi.spyOn(api, 'siteSettings').mockResolvedValue({
      ...settings,
      scheduleStatus: 'ACTIVE',
      scheduleCron: '0 3 * * *',
      scheduleNextRunAt: '2026-07-25T00:00:00+00:00',
    });
    vi.spyOn(api, 'updateSiteSettings').mockResolvedValue(settings);
    renderWithQuery(<SiteSettings siteId={site.id} />);

    expect(await screen.findByText('Europe/Moscow')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'По понедельникам' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить настройки' }));
    await waitFor(() =>
      expect(api.updateSiteSettings).toHaveBeenCalledWith(
        site.id,
        expect.objectContaining({ scheduleCron: '0 3 * * 1' }),
      ),
    );
  });
});
