'use client';

import type { PageSnapshotView } from '@smart-seo/contracts';
import { Button, Panel, StatusBadge } from '@smart-seo/ui';
import { useQuery } from '@tanstack/react-query';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';

import {
  changeLabels,
  formatDate,
  reasonLabels,
  runStatusLabels,
  sourceLabels,
} from '@/lib/audit-format';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

import { LoadingPanel, StatePanel } from './state-panel';

function Value({ children }: { children: React.ReactNode }) {
  return <dd className="mt-1 break-words text-stone-100">{children ?? '—'}</dd>;
}

function Snapshot({ snapshot, timezone }: { snapshot: PageSnapshotView; timezone: string }) {
  const fields: [string, React.ReactNode][] = [
    ['Запрошенный URL', snapshot.fetchedUrl],
    ['Финальный URL', snapshot.finalUrl],
    ['HTTP-статус', snapshot.httpStatus ?? '—'],
    ['Content-Type', snapshot.contentType ?? '—'],
    ['Время ответа', snapshot.responseTimeMs === null ? '—' : `${snapshot.responseTimeMs} мс`],
    [
      'Размер',
      snapshot.sizeBytes === null ? '—' : `${snapshot.sizeBytes.toLocaleString('ru-RU')} байт`,
    ],
    ['Title', snapshot.title ?? '—'],
    ['Description', snapshot.description ?? '—'],
    ['H1', snapshot.h1.join(' · ') || '—'],
    ['Canonical', snapshot.canonicalUrl ?? '—'],
    ['Meta robots', snapshot.metaRobots.join(', ') || '—'],
    ['X-Robots-Tag', snapshot.xRobotsTag.join(', ') || '—'],
    ['Язык', snapshot.language ?? '—'],
    ['Слов', snapshot.wordCount ?? '—'],
    ['Внутренних ссылок', snapshot.internalLinksCount],
    ['Внешних ссылок', snapshot.externalLinksCount],
    ['Глубина обхода', snapshot.crawlDepth],
    ['Источник', sourceLabels[snapshot.discoverySource]],
    [
      'Разрешено robots.txt',
      snapshot.robotsAllowed === null ? 'Не определено' : snapshot.robotsAllowed ? 'Да' : 'Нет',
    ],
    ['Проверено', formatDate(snapshot.createdAt, timezone)],
  ];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <StatusBadge tone={snapshot.isIndexable ? 'progress' : 'warning'}>
          {snapshot.isIndexable ? 'Технически индексируема' : 'Технически не индексируема'}
        </StatusBadge>
        {snapshot.fetchErrorCode ? (
          <StatusBadge tone="danger">Ошибка: {snapshot.fetchErrorCode}</StatusBadge>
        ) : null}
      </div>
      {snapshot.indexabilityReasons.length ? (
        <div>
          <h3 className="text-sm font-medium">Причины неиндексируемости</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-stone-300">
            {snapshot.indexabilityReasons.map((reason) => (
              <li key={reason}>{reasonLabels[reason]}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {snapshot.fetchErrorMessage ? (
        <p className="rounded-xl border border-rose-300/20 bg-rose-300/10 p-3 text-sm" role="alert">
          {snapshot.fetchErrorMessage}
        </p>
      ) : null}
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="text-stone-400">{label}</dt>
            <Value>{value}</Value>
          </div>
        ))}
      </dl>
      <div>
        <h3 className="text-sm font-medium">Цепочка редиректов</h3>
        {snapshot.redirectChain.length ? (
          <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">
            {snapshot.redirectChain.map((hop, index) => (
              <li className="break-all" key={`${hop.url}-${index}`}>
                {hop.status} → {hop.url}
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-sm text-stone-400">Редиректов нет.</p>
        )}
      </div>
    </div>
  );
}

export function PageAuditDetail({
  pageId,
  siteId,
  timezone: timezoneOverride,
}: {
  pageId: string;
  siteId: string;
  timezone?: string;
}) {
  const [cursor, setCursor] = useState<string>();
  const auth = useQuery({ queryKey: queryKeys.auth, queryFn: api.me });
  const detail = useQuery({
    queryKey: queryKeys.pageDetail(pageId),
    queryFn: () => api.pageDetail(pageId),
  });
  const history = useQuery({
    queryKey: queryKeys.pageSnapshots(pageId, cursor),
    queryFn: () => api.pageSnapshots(pageId, { cursor, limit: 20 }),
  });
  if (detail.isPending) return <LoadingPanel label="Загружаем карточку страницы" />;
  if (detail.isError) {
    return (
      <StatePanel
        actionLabel="Повторить"
        description="Страница не найдена или недоступна."
        kind="error"
        onAction={() => void detail.refetch()}
        title="Не удалось открыть страницу"
      />
    );
  }
  const timezone =
    timezoneOverride ??
    auth.data?.workspaces.find((workspace) => workspace.id === detail.data.page.workspaceId)
      ?.timezone ??
    'Europe/Moscow';
  const snapshot = detail.data.latestAttempt;
  return (
    <div className="space-y-6">
      <div>
        <Link className="text-sm text-emerald-300" href={`/sites/${siteId}/pages` as Route}>
          ← Все страницы
        </Link>
        <h1 className="mt-3 text-2xl font-semibold">Карточка страницы</h1>
        <p className="mt-2 break-all text-sm text-stone-300">{detail.data.page.url}</p>
      </div>
      <Panel className="p-5">
        <h2 className="text-lg font-semibold">Последняя попытка</h2>
        <div className="mt-4">
          {snapshot ? (
            <Snapshot snapshot={snapshot} timezone={timezone} />
          ) : (
            <p className="text-sm text-stone-400">Снимков пока нет.</p>
          )}
        </div>
      </Panel>
      <Panel className="p-5">
        <h2 className="text-lg font-semibold">Изменения от предыдущего успешного снимка</h2>
        <p className="mt-2 text-sm text-stone-400">
          Последний успешный:{' '}
          {formatDate(detail.data.latestSuccessful?.createdAt ?? null, timezone)}
          {' · '}Предыдущий успешный:{' '}
          {formatDate(detail.data.previousSuccessful?.createdAt ?? null, timezone)}
        </p>
        {detail.data.changeCodes.length ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {detail.data.changeCodes.map((code) => (
              <li key={code}>
                <StatusBadge tone="warning">{changeLabels[code]}</StatusBadge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-stone-400">
            Изменений нет или сравнение пока недоступно.
          </p>
        )}
      </Panel>
      <Panel className="overflow-x-auto p-5">
        <h2 className="text-lg font-semibold">История снимков</h2>
        {history.isPending ? (
          <p className="mt-3 text-sm text-stone-400">Загружаем историю…</p>
        ) : null}
        {history.isError ? (
          <p className="mt-3 text-sm text-rose-200" role="alert">
            Не удалось загрузить историю.
          </p>
        ) : null}
        {history.data?.items.length === 0 ? (
          <p className="mt-3 text-sm text-stone-400">История пуста.</p>
        ) : null}
        {history.data?.items.length ? (
          <table className="mt-4 w-full min-w-[44rem] text-left text-sm">
            <caption className="sr-only">История снимков страницы</caption>
            <thead>
              <tr className="border-b border-white/10">
                <th className="py-2" scope="col">
                  Проверено
                </th>
                <th scope="col">Запуск</th>
                <th scope="col">HTTP</th>
                <th scope="col">Индексируемость</th>
              </tr>
            </thead>
            <tbody>
              {history.data.items.map((item) => (
                <tr className="border-b border-white/5" key={item.id}>
                  <td className="py-3">{formatDate(item.createdAt, timezone)}</td>
                  <td>{runStatusLabels[item.runStatus]}</td>
                  <td>{item.httpStatus ?? '—'}</td>
                  <td>{item.isIndexable ? 'Да' : 'Нет'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {history.data?.pageInfo.hasNextPage ? (
          <Button
            className="mt-4"
            onClick={() => setCursor(history.data?.pageInfo.nextCursor ?? undefined)}
            variant="secondary"
          >
            Следующие 20
          </Button>
        ) : null}
      </Panel>
    </div>
  );
}
