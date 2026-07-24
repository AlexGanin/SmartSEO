'use client';

import type { CrawlRunStatus, CrawlRunView } from '@smart-seo/contracts';
import { Panel, StatusBadge } from '@smart-seo/ui';
import { useQuery } from '@tanstack/react-query';
import type { Route } from 'next';
import Link from 'next/link';

import { formatDate, runStatusLabels, scheduleLabels, statusTone } from '@/lib/audit-format';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { siteStatusLabels } from '@/lib/roles';

import { LoadingPanel, StatePanel } from './state-panel';
import { CrawlOverview } from './crawl-overview';

const terminal = new Set<CrawlRunStatus>(['COMPLETED', 'FAILED', 'CANCELLED']);

function RunLine({
  label,
  run,
  timezone,
}: {
  label: string;
  run: CrawlRunView | null;
  timezone: string;
}) {
  return (
    <div>
      <dt className="text-stone-400">{label}</dt>
      <dd className="mt-1 flex flex-wrap items-center gap-2">
        {run ? (
          <>
            <StatusBadge tone={statusTone(run.status)}>{runStatusLabels[run.status]}</StatusBadge>
            <span>{formatDate(run.finishedAt ?? run.startedAt ?? run.createdAt, timezone)}</span>
          </>
        ) : (
          '—'
        )}
      </dd>
    </div>
  );
}

export function SiteAuditDashboard({
  pollIntervalMs = 2_000,
  siteId,
}: {
  pollIntervalMs?: number;
  siteId: string;
}) {
  const dashboard = useQuery({
    queryKey: queryKeys.dashboard(siteId),
    queryFn: () => api.dashboard(siteId),
    refetchInterval: (query) => {
      const active = query.state.data?.activeRun;
      return active && !terminal.has(active.status) ? pollIntervalMs : false;
    },
  });
  const auth = useQuery({ queryKey: queryKeys.auth, queryFn: api.me });
  const siteView = useQuery({ queryKey: queryKeys.site(siteId), queryFn: () => api.site(siteId) });

  if (dashboard.isPending) return <LoadingPanel label="Загружаем показатели сайта" />;
  if (dashboard.isError) {
    return (
      <StatePanel
        actionLabel="Повторить"
        description="Показатели не найдены, недоступны или API временно не отвечает."
        kind="error"
        onAction={() => void dashboard.refetch()}
        title="Не удалось загрузить обзор"
      />
    );
  }

  const { site, summary, timezone, activeRun, lastRun, lastCompletedRun, schedule } =
    dashboard.data;
  const metrics = summary
    ? [
        ['Известные страницы', summary.knownPages],
        ['Технически индексируемые', summary.indexablePages],
        ['HTTP 2xx', summary.http2xx],
        ['HTTP 3xx', summary.http3xx],
        ['HTTP 4xx', summary.http4xx],
        ['HTTP 5xx', summary.http5xx],
        ['Ошибки загрузки', summary.fetchErrors],
        ['Noindex', summary.noindexPages],
        ['Запрещены robots.txt', summary.robotsBlockedPages],
        ['Canonical на другой URL', summary.canonicalToOtherPages],
      ]
    : [];

  return (
    <div className="space-y-6">
      <Panel className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-stone-400">Сайт</p>
            <h1 className="mt-1 text-2xl font-semibold">{site.name}</h1>
            <p className="mt-1 break-all text-sm text-stone-400">{site.baseUrl}</p>
          </div>
          <StatusBadge tone={site.status === 'ACTIVE' ? 'progress' : 'warning'}>
            {siteStatusLabels[site.status]}
          </StatusBadge>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="p-5 lg:col-span-2">
          <h2 className="text-lg font-semibold">Сканирование</h2>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <RunLine label="Последний запуск" run={lastRun} timezone={timezone} />
            <RunLine label="Последний успешный запуск" run={lastCompletedRun} timezone={timezone} />
          </dl>
          {activeRun ? (
            <div className="mt-4 rounded-xl border border-sky-300/20 bg-sky-300/10 p-4">
              <p className="font-medium">Фоновое задание: {runStatusLabels[activeRun.status]}</p>
              <p className="mt-1 text-sm text-stone-300">
                Обработано {activeRun.processedCount} из {Math.max(activeRun.discoveredCount, 1)}
              </p>
            </div>
          ) : (
            <p className="mt-4 text-sm text-stone-400">Активных фоновых заданий нет.</p>
          )}
          <Link
            className="mt-4 inline-flex text-sm text-emerald-300"
            href={`/sites/${siteId}/crawls` as Route}
          >
            Открыть историю сканирований
          </Link>
        </Panel>
        <Panel className="p-5">
          <h2 className="text-lg font-semibold">Расписание</h2>
          <p className="mt-3">
            <StatusBadge
              tone={
                schedule.status === 'ERROR'
                  ? 'danger'
                  : schedule.status === 'ACTIVE'
                    ? 'progress'
                    : 'neutral'
              }
            >
              {scheduleLabels[schedule.status]}
            </StatusBadge>
          </p>
          <p className="mt-3 text-sm text-stone-400">
            Следующий запуск: {formatDate(schedule.nextRunAt, timezone)}
          </p>
        </Panel>
      </div>

      {summary ? (
        <>
          <section aria-labelledby="audit-metrics-title">
            <h2 className="mb-3 text-lg font-semibold" id="audit-metrics-title">
              Текущий технический аудит
            </h2>
            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              {metrics.map(([label, value]) => (
                <Panel className="p-4" key={label}>
                  <dt className="text-sm text-stone-400">{label}</dt>
                  <dd className="mt-2 text-2xl font-semibold">{value}</dd>
                </Panel>
              ))}
            </dl>
          </section>
          <Panel className="p-5">
            <h2 className="text-lg font-semibold">Изменения после предыдущего полного обхода</h2>
            <dl className="mt-4 grid gap-3 sm:grid-cols-3">
              {[
                ['Новые', summary.addedPages],
                ['Исчезнувшие', summary.removedPages],
                ['Изменившиеся', summary.changedPages],
              ].map(([label, value]) => (
                <div className="rounded-xl bg-white/5 p-4" key={label}>
                  <dt className="text-sm text-stone-400">{label}</dt>
                  <dd className="mt-1 text-xl font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            {summary.removalsSuppressed ? (
              <p className="mt-4 text-sm text-amber-200">
                Исчезнувшие страницы не определялись: обход был неполным.
              </p>
            ) : null}
          </Panel>
        </>
      ) : (
        <StatePanel
          description="После первого завершённого обхода здесь появятся реальные показатели."
          title="Данных аудита пока нет"
        />
      )}

      <section aria-labelledby="future-title">
        <h2 className="mb-3 text-lg font-semibold" id="future-title">
          Поисковые данные
        </h2>
        <div className="grid gap-3 md:grid-cols-3">
          {['Google Search Console', 'Яндекс Вебмастер', 'Мониторинг позиций'].map((label) => (
            <Panel className="p-4" key={label}>
              <h3 className="font-medium">{label}</h3>
              <p className="mt-2 text-sm text-stone-400">
                Интеграция будет доступна на следующих этапах.
              </p>
            </Panel>
          ))}
        </div>
      </section>
      <CrawlOverview
        role={
          auth.data?.workspaces.find((workspace) => workspace.id === siteView.data?.workspaceId)
            ?.role
        }
        siteId={siteId}
        timezone={timezone}
      />
    </div>
  );
}
