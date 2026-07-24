'use client';

import type { CrawlRunStatus } from '@smart-seo/contracts';
import { Button, Panel, StatusBadge } from '@smart-seo/ui';
import { useQuery } from '@tanstack/react-query';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';

import {
  changeLabels,
  formatDate,
  formatDuration,
  runStatusLabels,
  statusTone,
  triggerLabels,
} from '@/lib/audit-format';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

import { LoadingPanel, StatePanel } from './state-panel';

const activeStatuses = new Set<CrawlRunStatus>(['QUEUED', 'RUNNING', 'CANCELLING']);

function displayChangeValue(value: string | number | boolean | string[] | null): string {
  if (value === null) return 'не задано';
  if (Array.isArray(value)) return value.join(', ') || 'пусто';
  if (typeof value === 'boolean') return value ? 'да' : 'нет';
  return String(value);
}

export function CrawlRunDetail({
  crawlRunId,
  pollIntervalMs = 2_000,
  siteId,
  timezone: timezoneOverride,
}: {
  crawlRunId: string;
  pollIntervalMs?: number;
  siteId: string;
  timezone?: string;
}) {
  const [cursor, setCursor] = useState<string>();
  const auth = useQuery({ queryKey: queryKeys.auth, queryFn: api.me });
  const detail = useQuery({
    queryKey: queryKeys.crawlDetail(crawlRunId),
    queryFn: () => api.crawlRunDetail(crawlRunId),
    refetchInterval: (query) =>
      activeStatuses.has(query.state.data?.run.status ?? 'COMPLETED') ? pollIntervalMs : false,
  });
  const changes = useQuery({
    queryKey: queryKeys.crawlChanges(crawlRunId, cursor),
    queryFn: () => api.crawlRunChanges(crawlRunId, { cursor, limit: 50 }),
    enabled: detail.data?.comparisonAvailable === true,
  });
  if (detail.isPending) return <LoadingPanel label="Загружаем запуск" />;
  if (detail.isError)
    return (
      <StatePanel
        actionLabel="Повторить"
        description="Запуск не найден или недоступен."
        kind="error"
        onAction={() => void detail.refetch()}
        title="Не удалось открыть запуск"
      />
    );
  const { run } = detail.data;
  const timezone =
    timezoneOverride ??
    auth.data?.workspaces.find((workspace) => workspace.id === run.workspaceId)?.timezone ??
    'Europe/Moscow';
  return (
    <div className="space-y-6">
      <div>
        <Link className="text-sm text-emerald-300" href={`/sites/${siteId}/crawls` as Route}>
          ← История сканирований
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">Сканирование</h1>
          <StatusBadge tone={statusTone(run.status)}>{runStatusLabels[run.status]}</StatusBadge>
        </div>
        <p className="mt-1 text-sm text-stone-400">
          {triggerLabels[run.trigger]} · {formatDate(run.createdAt, timezone)}
        </p>
      </div>
      <Panel className="p-5">
        <h2 className="text-lg font-semibold">Прогресс и итог</h2>
        <progress
          aria-label="Прогресс сканирования"
          className="mt-4 h-2 w-full accent-emerald-400"
          max={100}
          value={detail.data.progressPercent}
        >
          {detail.data.progressPercent}%
        </progress>
        <dl className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ['Обнаружено', run.discoveredCount],
            ['Обработано', run.processedCount],
            ['Успешно', run.successCount],
            ['Ошибки', run.errorCount],
            ['Пропущено', run.skippedCount],
            ['Длительность', formatDuration(detail.data.durationMs)],
          ].map(([label, value]) => (
            <div className="rounded-xl bg-white/5 p-3" key={label}>
              <dt className="text-sm text-stone-400">{label}</dt>
              <dd className="mt-1 font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        {run.limitReached ? (
          <p className="mt-4 text-sm text-amber-200">Достигнут установленный лимит страниц.</p>
        ) : null}
        {run.errorMessage ? (
          <p className="mt-4 rounded-xl bg-rose-300/10 p-3 text-sm" role="alert">
            {run.errorCode ? `${run.errorCode}: ` : ''}
            {run.errorMessage}
          </p>
        ) : null}
      </Panel>
      <div className="grid gap-4 md:grid-cols-2">
        {(
          [
            ['Ошибки', detail.data.errors],
            ['Причины пропуска', detail.data.skips],
          ] as const
        ).map(([title, groups]) => (
          <Panel className="p-5" key={title}>
            <h2 className="font-semibold">{title}</h2>
            {groups.length ? (
              <ul className="mt-3 space-y-2 text-sm">
                {groups.map((group) => (
                  <li className="flex justify-between gap-3" key={group.code}>
                    <span>{group.code}</span>
                    <strong>{group.count}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-stone-400">Нет.</p>
            )}
          </Panel>
        ))}
      </div>
      <Panel className="p-5">
        <h2 className="text-lg font-semibold">Сравнение</h2>
        {!detail.data.comparisonAvailable ? (
          <p className="mt-3 text-sm text-stone-400">
            Сравнение недоступно. Baseline — только предыдущий завершённый полный обход.
          </p>
        ) : null}
        {detail.data.baselineCrawlRunId ? (
          <Link
            className="mt-3 inline-flex text-sm text-emerald-300"
            href={`/sites/${siteId}/crawls/${detail.data.baselineCrawlRunId}` as Route}
          >
            Открыть базовый запуск
          </Link>
        ) : null}
        {changes.data?.removalsSuppressed ? (
          <p className="mt-3 text-sm text-amber-200">
            Удалённые URL не определялись из-за неполного покрытия.
          </p>
        ) : null}
        {changes.isError ? (
          <p className="mt-3 text-sm text-rose-200" role="alert">
            Не удалось загрузить изменения.
          </p>
        ) : null}
        {changes.data?.items.length === 0 ? (
          <p className="mt-3 text-sm text-stone-400">Изменений не обнаружено.</p>
        ) : null}
        {changes.data?.items.length ? (
          <ul className="mt-4 divide-y divide-white/5">
            {changes.data.items.map((item) => (
              <li className="py-4" key={item.id}>
                <Link
                  className="break-all text-sm text-emerald-300"
                  href={`/sites/${siteId}/pages/${item.pageId}` as Route}
                >
                  {item.url}
                </Link>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {item.codes.map((code) => (
                    <li key={code}>
                      <StatusBadge tone={code === 'REMOVED' ? 'warning' : 'neutral'}>
                        {changeLabels[code]}
                      </StatusBadge>
                    </li>
                  ))}
                </ul>
                {item.changes.length ? (
                  <dl className="mt-3 grid gap-2 text-xs text-stone-300">
                    {item.changes.map((change) => (
                      <div className="grid gap-1 sm:grid-cols-[12rem_1fr]" key={change.code}>
                        <dt>{changeLabels[change.code]}</dt>
                        <dd className="break-words">
                          <span className="text-stone-500">Было:</span>{' '}
                          {displayChangeValue(change.before)}
                          {' → '}
                          <span className="text-stone-500">Стало:</span>{' '}
                          {displayChangeValue(change.after)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {changes.data?.pageInfo.hasNextPage ? (
          <Button
            className="mt-4"
            onClick={() => setCursor(changes.data?.pageInfo.nextCursor ?? undefined)}
            variant="secondary"
          >
            Следующие изменения
          </Button>
        ) : null}
      </Panel>
    </div>
  );
}
