import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from '@/lib/api-client';
import { ownerAuth, renderWithQuery } from '@/test/render';

import { ProjectForm } from './project-form';
import { SiteForm } from './site-form';

const push = vi.fn();
const back = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, back }) }));

describe('create mutations', () => {
  afterEach(() => vi.restoreAllMocks());

  it('создаёт проект из валидированной формы', async () => {
    vi.spyOn(api, 'createProject').mockResolvedValue({
      id: '33333333-3333-4333-8333-333333333333',
      workspaceId: ownerAuth.workspaces[0]?.id ?? '',
      name: 'Новый проект',
      description: null,
      status: 'ACTIVE',
      createdAt: '2026-07-23T08:00:00+00:00',
      updatedAt: '2026-07-23T08:00:00+00:00',
    });
    renderWithQuery(<ProjectForm />);
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Новый проект' } });
    fireEvent.click(screen.getByRole('button', { name: 'Создать проект' }));
    await waitFor(() => expect(api.createProject).toHaveBeenCalled());
    expect(push).toHaveBeenCalledWith('/projects/33333333-3333-4333-8333-333333333333');
  });

  it('изменяет статус проекта через PATCH-форму редактирования', async () => {
    const project = {
      id: '33333333-3333-4333-8333-333333333333',
      workspaceId: ownerAuth.workspaces[0]?.id ?? '',
      name: 'Проект',
      description: null,
      status: 'ACTIVE' as const,
      createdAt: '2026-07-23T08:00:00+00:00',
      updatedAt: '2026-07-23T08:00:00+00:00',
    };
    vi.spyOn(api, 'updateProject').mockResolvedValue({ ...project, status: 'ARCHIVED' });
    renderWithQuery(<ProjectForm project={project} />);

    fireEvent.change(screen.getByLabelText('Статус'), { target: { value: 'ARCHIVED' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить проект' }));

    await waitFor(() =>
      expect(api.updateProject).toHaveBeenCalledWith(
        project.id,
        expect.objectContaining({ status: 'ARCHIVED' }),
      ),
    );
  });

  it('добавляет сайт и открывает его обзор', async () => {
    vi.spyOn(api, 'createSite').mockResolvedValue({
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
    });
    renderWithQuery(<SiteForm projectId="33333333-3333-4333-8333-333333333333" />);
    fireEvent.change(screen.getByLabelText('Название сайта'), {
      target: { value: 'Основной сайт' },
    });
    fireEvent.change(screen.getByLabelText('Адрес сайта'), {
      target: { value: 'https://example.ru/' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить сайт' }));
    await waitFor(() => expect(api.createSite).toHaveBeenCalled());
    expect(push).toHaveBeenCalledWith('/sites/44444444-4444-4444-8444-444444444444/overview');
  });
});
