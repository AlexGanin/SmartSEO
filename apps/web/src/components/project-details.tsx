'use client';

import { Panel, StatusBadge } from '@smart-seo/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Globe2 } from 'lucide-react';
import Link from 'next/link';

import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { canWrite, siteStatusLabels } from '@/lib/roles';

import { PageHeading } from './page-heading';
import { ProjectForm } from './project-form';
import { SiteForm } from './site-form';
import { LoadingPanel, StatePanel } from './state-panel';

export function ProjectDetails({ projectId }: { projectId: string }) {
  const auth = useQuery({ queryKey: queryKeys.auth, queryFn: api.me });
  const project = useQuery({
    queryKey: queryKeys.project(projectId),
    queryFn: () => api.project(projectId),
  });
  const sites = useQuery({
    queryKey: queryKeys.sites(projectId),
    queryFn: () => api.sites(projectId),
  });
  const workspace = auth.data?.workspaces.find((item) => item.id === project.data?.workspaceId);

  if (project.isPending) return <LoadingPanel label="Загружаем проект" />;
  if (project.isError) {
    return (
      <StatePanel
        actionLabel="Повторить"
        description="Проект не найден, недоступен или API временно не отвечает."
        kind="error"
        onAction={() => void project.refetch()}
        title="Не удалось открыть проект"
      />
    );
  }

  return (
    <>
      <PageHeading
        description={project.data.description || 'Описание проекта не добавлено.'}
        eyebrow="Проект"
        title={project.data.name}
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,.8fr)]">
        <section aria-labelledby="sites-heading">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold" id="sites-heading">
              Сайты
            </h2>
            <span className="text-xs text-stone-400">{sites.data?.items.length ?? 0} шт.</span>
          </div>
          {sites.isPending ? <LoadingPanel label="Загружаем сайты" /> : null}
          {sites.isError ? (
            <StatePanel
              actionLabel="Повторить"
              description="Не удалось получить список сайтов."
              kind="error"
              onAction={() => void sites.refetch()}
              title="Сайты не загрузились"
            />
          ) : null}
          {sites.data?.items.length === 0 ? (
            <StatePanel
              description="Добавьте сайт через форму справа. На этом этапе адрес сохраняется без сетевой проверки."
              title="Сайтов пока нет"
            />
          ) : null}
          <div className="space-y-3">
            {sites.data?.items.map((site) => (
              <Link className="group block" href={`/sites/${site.id}/overview`} key={site.id}>
                <Panel className="flex items-center gap-4 p-4 transition hover:border-emerald-300/25">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/5 text-stone-400">
                    <Globe2 aria-hidden="true" className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate font-medium">{site.name}</h3>
                      <StatusBadge tone={site.status === 'ACTIVE' ? 'progress' : 'warning'}>
                        {siteStatusLabels[site.status]}
                      </StatusBadge>
                    </div>
                    <p className="mt-1 truncate text-xs text-stone-400" title={site.baseUrl}>
                      {site.baseUrl}
                    </p>
                  </div>
                  <ArrowRight
                    aria-hidden="true"
                    className="size-4 text-stone-600 group-hover:text-emerald-300"
                  />
                </Panel>
              </Link>
            ))}
          </div>
        </section>
        <aside className="space-y-6">
          {workspace && canWrite(workspace.role) ? (
            <Panel className="p-5">
              <h2 className="mb-5 text-lg font-semibold">Добавить сайт</h2>
              <SiteForm projectId={projectId} />
            </Panel>
          ) : (
            <StatePanel
              description="Добавлять сайты могут владелец и администратор workspace."
              kind="permission"
              title="Только просмотр"
            />
          )}
          {workspace && canWrite(workspace.role) ? (
            <Panel className="p-5">
              <h2 className="mb-5 text-lg font-semibold">Основные настройки проекта</h2>
              <ProjectForm project={project.data} />
            </Panel>
          ) : null}
        </aside>
      </div>
    </>
  );
}
