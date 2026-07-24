'use client';

import { Panel, StatusBadge } from '@smart-seo/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Plus } from 'lucide-react';
import Link from 'next/link';

import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { canWrite } from '@/lib/roles';

import { PageHeading } from './page-heading';
import { LoadingPanel, StatePanel } from './state-panel';

const statusLabels = { ACTIVE: 'Активен', PAUSED: 'Приостановлен', ARCHIVED: 'В архиве' } as const;

export function ProjectList() {
  const auth = useQuery({ queryKey: queryKeys.auth, queryFn: api.me });
  const workspace = auth.data?.workspaces[0];
  const projects = useQuery({
    queryKey: queryKeys.projects(workspace?.id ?? ''),
    queryFn: () => {
      if (!workspace) throw new Error('Workspace is required');
      return api.projects(workspace.id);
    },
    enabled: Boolean(workspace),
  });

  if (!workspace) {
    return (
      <StatePanel
        description="У вашей учётной записи нет доступного рабочего пространства."
        kind="permission"
        title="Нет доступа к workspace"
      />
    );
  }

  return (
    <>
      <PageHeading
        description="Группируйте сайты по клиентам, продуктам или направлениям."
        eyebrow="Рабочее пространство"
        title="Проекты"
      />
      {canWrite(workspace.role) ? (
        <div className="-mt-20 mb-7 flex justify-end sm:mt-[-4.25rem]">
          <Link
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-300 px-5 text-sm font-medium text-emerald-950 transition hover:bg-emerald-200"
            href="/projects/new"
          >
            <Plus aria-hidden="true" className="size-4" />
            Новый проект
          </Link>
        </div>
      ) : (
        <div className="mb-6 rounded-xl border border-amber-300/20 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">
          Роль «{workspace.role}» позволяет просматривать проекты, но не изменять их.
        </div>
      )}
      {projects.isPending ? <LoadingPanel label="Загружаем проекты" /> : null}
      {projects.isError ? (
        <StatePanel
          actionLabel="Повторить"
          description="Список проектов не загрузился. Данные не были изменены."
          kind="error"
          onAction={() => void projects.refetch()}
          title="Не удалось загрузить проекты"
        />
      ) : null}
      {projects.data?.items.length === 0 ? (
        <StatePanel
          description={
            canWrite(workspace.role)
              ? 'Создайте первый проект, а затем добавьте в него сайт.'
              : 'В рабочем пространстве пока нет доступных проектов.'
          }
          title="Проектов пока нет"
        />
      ) : null}
      {projects.data?.items.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.data.items.map((project) => (
            <Link className="group block" href={`/projects/${project.id}`} key={project.id}>
              <Panel className="h-full p-5 transition hover:border-emerald-300/25 hover:bg-white/[0.05]">
                <div className="flex items-start justify-between gap-4">
                  <StatusBadge tone={project.status === 'ACTIVE' ? 'progress' : 'neutral'}>
                    {statusLabels[project.status]}
                  </StatusBadge>
                  <ArrowRight
                    aria-hidden="true"
                    className="size-4 text-stone-600 transition group-hover:translate-x-1 group-hover:text-emerald-300"
                  />
                </div>
                <h2 className="mt-5 text-lg font-semibold">{project.name}</h2>
                <p className="mt-2 line-clamp-3 text-sm leading-6 text-stone-400">
                  {project.description || 'Описание проекта не добавлено.'}
                </p>
              </Panel>
            </Link>
          ))}
        </div>
      ) : null}
    </>
  );
}
