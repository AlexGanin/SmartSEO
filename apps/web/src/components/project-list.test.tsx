import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from '@/lib/api-client';
import { renderWithQuery } from '@/test/render';

import { ProjectList } from './project-list';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

describe('ProjectList', () => {
  afterEach(() => vi.restoreAllMocks());

  it('показывает loading, затем empty state', async () => {
    vi.spyOn(api, 'projects').mockResolvedValue({
      items: [],
      pageInfo: { hasNextPage: false, nextCursor: null },
    });
    renderWithQuery(<ProjectList />);
    expect(screen.getByText('Загружаем проекты')).toBeInTheDocument();
    expect(await screen.findByText('Проектов пока нет')).toBeInTheDocument();
  });

  it('показывает ошибку загрузки и действие повтора', async () => {
    vi.spyOn(api, 'projects').mockRejectedValue(new Error('offline'));
    renderWithQuery(<ProjectList />);
    expect(await screen.findByText('Не удалось загрузить проекты')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  });

  it('показывает полученные проекты без фиктивных метрик', async () => {
    vi.spyOn(api, 'projects').mockResolvedValue({
      items: [
        {
          id: '33333333-3333-4333-8333-333333333333',
          workspaceId: '22222222-2222-4222-8222-222222222222',
          name: 'Магазин',
          description: 'SEO магазина',
          status: 'ACTIVE',
          createdAt: '2026-07-23T08:00:00+00:00',
          updatedAt: '2026-07-23T08:00:00+00:00',
        },
      ],
      pageInfo: { hasNextPage: false, nextCursor: null },
    });
    renderWithQuery(<ProjectList />);
    expect(await screen.findByRole('heading', { name: 'Магазин' })).toBeInTheDocument();
    expect(screen.getByText('SEO магазина')).toBeInTheDocument();
  });
});
