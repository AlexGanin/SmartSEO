'use client';

import { crawlRunHistoryListQuerySchema } from '@smart-seo/contracts';
import { Button, Panel, Select, StatusBadge } from '@smart-seo/ui';
import { useQuery } from '@tanstack/react-query';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';

import {
  formatDate,
  formatDuration,
  runStatusLabels,
  statusTone,
  triggerLabels,
} from '@/lib/audit-format';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

import { LoadingPanel, StatePanel } from './state-panel';

export function CrawlHistory({
  siteId,
  timezone: timezoneOverride,
}: {
  siteId: string;
  timezone?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const auth = useQuery({ queryKey: queryKeys.auth, queryFn: api.me });
  const site = useQuery({ queryKey: queryKeys.site(siteId), queryFn: () => api.site(siteId) });
  const timezone =
    timezoneOverride ??
    auth.data?.workspaces.find((workspace) => workspace.id === site.data?.workspaceId)?.timezone ??
    'Europe/Moscow';
  const query = useMemo(() => {
    const candidate = Object.fromEntries(
      ['cursor', 'limit', 'sort', 'order', 'status', 'trigger']
        .filter((key) => params.has(key))
        .map((key) => [key, params.get(key)]),
    );
    const parsed = crawlRunHistoryListQuerySchema.safeParse(candidate);
    return parsed.success ? parsed.data : crawlRunHistoryListQuerySchema.parse({});
  }, [params]);
  const runs = useQuery({
    queryKey: queryKeys.crawlHistory(siteId, query),
    queryFn: () => api.crawlRunHistory(siteId, query),
  });
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'cursor') next.delete('cursor');
    router.replace(`${pathname}?${next.toString()}` as Route, { scroll: false });
  };
  return (
    <div className="space-y-5">
      <Panel className="grid gap-3 p-4 sm:grid-cols-3">
        <label className="grid gap-1 text-sm">
          <span>Статус</span>
          <Select
            onChange={(event) => update('status', event.target.value)}
            value={query.status ?? ''}
          >
            <option value="">Все</option>
            {Object.entries(runStatusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </label>
        <label className="grid gap-1 text-sm">
          <span>Тип запуска</span>
          <Select
            onChange={(event) => update('trigger', event.target.value)}
            value={query.trigger ?? ''}
          >
            <option value="">Все</option>
            {Object.entries(triggerLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </label>
        <label className="grid gap-1 text-sm">
          <span>Порядок</span>
          <Select onChange={(event) => update('order', event.target.value)} value={query.order}>
            <option value="desc">Сначала новые</option>
            <option value="asc">Сначала старые</option>
          </Select>
        </label>
      </Panel>
      {runs.isPending ? <LoadingPanel label="Загружаем сканирования" /> : null}
      {runs.isError ? (
        <StatePanel
          actionLabel="Повторить"
          description="История недоступна или API временно не отвечает."
          kind="error"
          onAction={() => void runs.refetch()}
          title="Не удалось загрузить сканирования"
        />
      ) : null}
      {runs.data?.items.length === 0 ? (
        <StatePanel
          description="Запустите первый обход с экрана обзора."
          title="Сканирований пока нет"
        />
      ) : null}
      {runs.data?.items.length ? (
        <Panel className="overflow-x-auto">
          <table className="w-full min-w-[70rem] text-left text-sm">
            <caption className="sr-only">История сканирований сайта</caption>
            <thead>
              <tr className="border-b border-white/10">
                {[
                  'Статус',
                  'Запуск',
                  'Создан',
                  'Начат',
                  'Завершён',
                  'Длительность',
                  'Обнаружено',
                  'Обработано',
                  'Успешно',
                  'Ошибки',
                  'Пропущено',
                  'Сравнение',
                ].map((label) => (
                  <th className="px-4 py-3" key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {runs.data.items.map((run) => (
                <tr className="border-b border-white/5 align-top" key={run.id}>
                  <td className="px-4 py-3">
                    <Link href={`/sites/${siteId}/crawls/${run.id}` as Route}>
                      <StatusBadge tone={statusTone(run.status)}>
                        {runStatusLabels[run.status]}
                      </StatusBadge>
                    </Link>
                  </td>
                  <td className="px-4 py-3">{triggerLabels[run.trigger]}</td>
                  <td className="px-4 py-3">{formatDate(run.createdAt, timezone)}</td>
                  <td className="px-4 py-3">{formatDate(run.startedAt, timezone)}</td>
                  <td className="px-4 py-3">{formatDate(run.finishedAt, timezone)}</td>
                  <td className="px-4 py-3">{formatDuration(run.durationMs)}</td>
                  <td className="px-4 py-3">{run.discoveredCount}</td>
                  <td className="px-4 py-3">{run.processedCount}</td>
                  <td className="px-4 py-3">{run.successCount}</td>
                  <td className="px-4 py-3">{run.errorCount}</td>
                  <td className="px-4 py-3">{run.skippedCount}</td>
                  <td className="px-4 py-3">
                    {run.comparisonState === 'COMPLETE'
                      ? `+${run.addedPages} / −${run.removedPages} / ~${run.changedPages}`
                      : run.comparisonState === 'PARTIAL'
                        ? 'Частично'
                        : 'Недоступно'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ) : null}
      {runs.data?.pageInfo.hasNextPage ? (
        <Button
          onClick={() => update('cursor', runs.data?.pageInfo.nextCursor ?? '')}
          variant="secondary"
        >
          Следующая страница
        </Button>
      ) : null}
    </div>
  );
}
