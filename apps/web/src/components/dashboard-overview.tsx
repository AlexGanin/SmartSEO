'use client';

import { Panel, StatusBadge } from '@smart-seo/ui';
import { useQuery } from '@tanstack/react-query';
import { FolderKanban, Globe2, ScanSearch } from 'lucide-react';
import Link from 'next/link';

import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

import { PageHeading } from './page-heading';
import { LoadingPanel, StatePanel } from './state-panel';

export function DashboardOverview() {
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
        description="Обратитесь к владельцу системы, чтобы получить доступ."
        kind="permission"
        title="Workspace недоступен"
      />
    );
  }
  if (projects.isPending) return <LoadingPanel label="Загружаем обзор" />;
  if (projects.isError) {
    return (
      <StatePanel
        actionLabel="Повторить"
        description="Не удалось получить данные текущего workspace."
        kind="error"
        onAction={() => void projects.refetch()}
        title="Обзор недоступен"
      />
    );
  }

  return (
    <>
      <PageHeading
        description="Управляйте проектами и сайтами. Данные аудита появятся после реализации crawler."
        eyebrow={workspace.name}
        title={`Здравствуйте, ${auth.data?.user.name ?? auth.data?.user.email ?? 'владелец'}`}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <Link href="/projects">
          <Panel className="flex h-full items-center gap-4 p-5 transition hover:border-emerald-300/25">
            <span className="grid size-12 place-items-center rounded-xl bg-emerald-300/10 text-emerald-200">
              <FolderKanban aria-hidden="true" className="size-6" />
            </span>
            <div>
              <p className="text-2xl font-semibold">{projects.data.items.length}</p>
              <p className="text-sm text-stone-400">Проектов в текущей выборке</p>
            </div>
          </Panel>
        </Link>
        <Panel className="flex items-center gap-4 p-5">
          <span className="grid size-12 place-items-center rounded-xl bg-white/5 text-stone-400">
            <Globe2 aria-hidden="true" className="size-6" />
          </span>
          <div>
            <p className="text-sm font-medium">Сайты доступны внутри проектов</p>
            <p className="mt-1 text-xs text-stone-400">
              Откройте проект, чтобы добавить или настроить сайт.
            </p>
          </div>
        </Panel>
      </div>
      <Panel className="mt-6 p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <ScanSearch aria-hidden="true" className="size-8 shrink-0 text-stone-600" />
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold">Технический аудит</h2>
              <StatusBadge>Будет доступен на этапе 2</StatusBadge>
            </div>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-400">
              Сканирования, метрики страниц и прогресс обхода ещё не реализованы. Smart SEO не
              показывает выдуманные результаты.
            </p>
          </div>
        </div>
      </Panel>
    </>
  );
}
