'use client';

import { Panel, StatusBadge } from '@smart-seo/ui';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Settings2 } from 'lucide-react';
import Link from 'next/link';

import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { canWrite, siteStatusLabels } from '@/lib/roles';

import { PageHeading } from './page-heading';
import { CrawlOverview } from './crawl-overview';
import { SiteBasicsForm } from './site-basics-form';
import { LoadingPanel, StatePanel } from './state-panel';

export function SiteOverview({ siteId }: { siteId: string }) {
  const auth = useQuery({ queryKey: queryKeys.auth, queryFn: api.me });
  const site = useQuery({ queryKey: queryKeys.site(siteId), queryFn: () => api.site(siteId) });
  const workspace = auth.data?.workspaces.find((item) => item.id === site.data?.workspaceId);
  if (site.isPending) return <LoadingPanel label="Загружаем сайт" />;
  if (site.isError) {
    return (
      <StatePanel
        actionLabel="Повторить"
        description="Сайт не найден, недоступен или API временно не отвечает."
        kind="error"
        onAction={() => void site.refetch()}
        title="Не удалось открыть сайт"
      />
    );
  }
  return (
    <>
      <PageHeading
        actions={
          <Link
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm hover:bg-white/5"
            href={`/sites/${siteId}/settings`}
          >
            <Settings2 aria-hidden="true" className="size-4" /> Настройки обхода
          </Link>
        }
        description={site.data.baseUrl}
        eyebrow="Сайт"
        title={site.data.name}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel className="p-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold">Состояние</h2>
            <StatusBadge tone={site.data.status === 'ACTIVE' ? 'progress' : 'warning'}>
              {siteStatusLabels[site.data.status]}
            </StatusBadge>
          </div>
          <dl className="mt-5 space-y-4 text-sm">
            <div>
              <dt className="text-stone-400">Нормализованный host</dt>
              <dd className="mt-1 break-all">{site.data.normalizedHost}</dd>
            </div>
            <div>
              <dt className="text-stone-400">Схема по умолчанию</dt>
              <dd className="mt-1">{site.data.defaultScheme}</dd>
            </div>
          </dl>
          <a
            className="mt-5 inline-flex items-center gap-2 text-sm text-emerald-300 hover:text-emerald-200"
            href={site.data.baseUrl}
            rel="noreferrer"
            target="_blank"
          >
            Открыть сайт <ExternalLink aria-hidden="true" className="size-4" />
            <span className="sr-only">в новой вкладке</span>
          </a>
        </Panel>
        <div className="lg:col-span-2">
          <CrawlOverview role={workspace?.role} siteId={siteId} timezone={workspace?.timezone} />
        </div>
        <Panel className="p-5 lg:col-span-2">
          <h2 className="mb-5 text-lg font-semibold">Основные настройки</h2>
          {workspace && canWrite(workspace.role) ? (
            <SiteBasicsForm site={site.data} />
          ) : (
            <StatePanel
              description="Изменять сайт могут владелец и администратор workspace."
              kind="permission"
              title="Только просмотр"
            />
          )}
        </Panel>
      </div>
    </>
  );
}
