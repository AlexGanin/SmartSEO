'use client';

import type { CrawlRunStatus, CrawlRunView, WorkspaceRole } from '@smart-seo/contracts';
import { Button, Panel, StatusBadge } from '@smart-seo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiClientError, api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { canWrite } from '@/lib/roles';

const ACTIVE_STATUSES = new Set<CrawlRunStatus>(['QUEUED', 'RUNNING', 'CANCELLING']);

const statusLabels: Record<CrawlRunStatus, string> = {
  QUEUED: 'В очереди (QUEUED)',
  RUNNING: 'Выполняется (RUNNING)',
  CANCELLING: 'Отменяется (CANCELLING)',
  CANCELLED: 'Отменено (CANCELLED)',
  COMPLETED: 'Завершено (COMPLETED)',
  FAILED: 'Ошибка (FAILED)',
};

const statusTones: Record<CrawlRunStatus, 'neutral' | 'progress' | 'warning' | 'danger'> = {
  QUEUED: 'neutral',
  RUNNING: 'progress',
  CANCELLING: 'warning',
  CANCELLED: 'warning',
  COMPLETED: 'progress',
  FAILED: 'danger',
};

function isActive(run: CrawlRunView | undefined): boolean {
  return run ? ACTIVE_STATUSES.has(run.status) : false;
}

function formatDate(value: string | null, timezone: string): string {
  if (!value) return '—';
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      dateStyle: 'medium',
      timeStyle: 'medium',
      timeZone: timezone,
    }).format(new Date(value));
  } catch {
    return new Intl.DateTimeFormat('ru-RU', {
      dateStyle: 'medium',
      timeStyle: 'medium',
      timeZone: 'Europe/Moscow',
    }).format(new Date(value));
  }
}

function safeHttpHref(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function errorMessage(error: Error | null): string | null {
  if (!error) return null;
  return error instanceof ApiClientError
    ? error.message
    : 'Не удалось выполнить действие. Повторите попытку.';
}

function RunDetails({ run, timezone }: { run: CrawlRunView; timezone: string }) {
  const total = Math.max(run.discoveredCount, run.processedCount + run.queuedCount, 1);
  const progress = Math.min(100, Math.round((run.processedCount / total) * 100));

  return (
    <div className="mt-5 space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge tone={statusTones[run.status]}>{statusLabels[run.status]}</StatusBadge>
        <span className="text-sm text-stone-400">Обработано {progress}%</span>
      </div>
      <div>
        <label className="sr-only" htmlFor={`crawl-progress-${run.id}`}>
          Прогресс сканирования
        </label>
        <progress
          className="h-2 w-full accent-emerald-400"
          id={`crawl-progress-${run.id}`}
          max={total}
          value={run.processedCount}
        >
          {progress}%
        </progress>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        {[
          ['Обнаружено', run.discoveredCount],
          ['В очереди', run.queuedCount],
          ['Обработано', run.processedCount],
          ['Успешно', run.successCount],
          ['С ошибкой', run.errorCount],
          ['Пропущено', run.skippedCount],
        ].map(([label, value]) => (
          <div className="rounded-xl bg-white/5 p-3" key={label}>
            <dt className="text-stone-400">{label}</dt>
            <dd className="mt-1 text-lg font-semibold text-stone-100">{value}</dd>
          </div>
        ))}
      </dl>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-stone-400">Создано</dt>
          <dd className="mt-1">{formatDate(run.createdAt, timezone)}</dd>
        </div>
        <div>
          <dt className="text-stone-400">Начато</dt>
          <dd className="mt-1">{formatDate(run.startedAt, timezone)}</dd>
        </div>
        <div>
          <dt className="text-stone-400">Завершено</dt>
          <dd className="mt-1">{formatDate(run.finishedAt, timezone)}</dd>
        </div>
        <div>
          <dt className="text-stone-400">Достигнут лимит страниц</dt>
          <dd className="mt-1">{run.limitReached ? 'Да' : 'Нет'}</dd>
        </div>
      </dl>
      {run.errorMessage ? (
        <p className="rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-100">
          {run.errorCode ? `${run.errorCode}: ` : ''}
          {run.errorMessage}
        </p>
      ) : null}
    </div>
  );
}

export function CrawlOverview({
  pollIntervalMs = 2_000,
  role,
  siteId,
  timezone = 'Europe/Moscow',
}: {
  pollIntervalMs?: number | undefined;
  role: WorkspaceRole | undefined;
  siteId: string;
  timezone?: string | undefined;
}) {
  const queryClient = useQueryClient();
  const runs = useQuery({
    queryKey: queryKeys.crawlRuns(siteId),
    queryFn: () => api.crawlRuns(siteId, 1),
    refetchInterval: (query) => (isActive(query.state.data?.items[0]) ? pollIntervalMs : false),
  });
  const latestRun = runs.data?.items[0];
  const pages = useQuery({
    queryKey: queryKeys.pages(siteId),
    queryFn: () => api.pages(siteId, 6),
    refetchInterval: isActive(latestRun) ? pollIntervalMs : false,
  });
  const canManage = canWrite(role);

  const refreshCrawler = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.crawlRuns(siteId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.pages(siteId) }),
    ]);
  };
  const start = useMutation({
    mutationFn: () => api.startCrawl(siteId),
    onSuccess: refreshCrawler,
  });
  const cancel = useMutation({
    mutationFn: (crawlRunId: string) => api.cancelCrawl(crawlRunId),
    onSuccess: refreshCrawler,
  });
  const mutationError = errorMessage(start.error ?? cancel.error);

  return (
    <div className="space-y-6">
      <Panel className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Сканирование</h2>
            <p className="mt-1 text-sm text-stone-400">
              Ручной обход сайта с сохранением прогресса и результатов.
            </p>
          </div>
          {canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={runs.isPending || runs.isError || isActive(latestRun) || start.isPending}
                onClick={() => start.mutate()}
              >
                {start.isPending ? 'Запускаем…' : 'Запустить сканирование'}
              </Button>
              {latestRun && isActive(latestRun) ? (
                <Button
                  disabled={latestRun.status === 'CANCELLING' || cancel.isPending}
                  onClick={() => cancel.mutate(latestRun.id)}
                  variant="secondary"
                >
                  {latestRun.status === 'CANCELLING' || cancel.isPending
                    ? 'Отмена выполняется…'
                    : 'Отменить сканирование'}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        {!canManage ? (
          <p className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/10 p-3 text-sm text-amber-100">
            Только владелец или администратор workspace может запускать и отменять сканирование.
            Результаты доступны в режиме просмотра.
          </p>
        ) : null}
        {mutationError ? (
          <p aria-live="assertive" className="mt-4 text-sm text-red-300" role="alert">
            {mutationError}
          </p>
        ) : null}
        {runs.isPending ? (
          <p aria-live="polite" className="mt-5 text-sm text-stone-400">
            Загружаем состояние сканирования…
          </p>
        ) : runs.isError ? (
          <div className="mt-5">
            <p className="text-sm text-red-300" role="alert">
              Не удалось загрузить состояние сканирования.
            </p>
            <Button className="mt-3" onClick={() => void runs.refetch()} variant="secondary">
              Повторить
            </Button>
          </div>
        ) : latestRun ? (
          <RunDetails run={latestRun} timezone={timezone} />
        ) : (
          <p className="mt-5 text-sm text-stone-400">
            Сканирований пока нет. Запустите первый обход, чтобы увидеть реальные данные.
          </p>
        )}
      </Panel>

      <Panel className="p-5">
        <h2 className="text-lg font-semibold">Последние обнаруженные страницы</h2>
        <p className="mt-1 text-sm text-stone-400">
          Краткая сводка Stage 2. Расширенный аудит появится на следующем этапе.
        </p>
        {pages.isPending ? (
          <p aria-live="polite" className="mt-5 text-sm text-stone-400">
            Загружаем страницы…
          </p>
        ) : pages.isError ? (
          <div className="mt-5">
            <p className="text-sm text-red-300" role="alert">
              Не удалось загрузить обнаруженные страницы.
            </p>
            <Button className="mt-3" onClick={() => void pages.refetch()} variant="secondary">
              Повторить
            </Button>
          </div>
        ) : pages.data.items.length === 0 ? (
          <p className="mt-5 text-sm text-stone-400">
            Страницы ещё не обнаружены. Они появятся после обработки первого обхода.
          </p>
        ) : (
          <ul className="mt-5 divide-y divide-white/10">
            {pages.data.items.map((page) => {
              const href = safeHttpHref(page.url);
              return (
                <li className="py-3 first:pt-0 last:pb-0" key={page.id}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    {href ? (
                      <a
                        className="min-w-0 break-all text-sm text-emerald-300 hover:text-emerald-200"
                        href={href}
                        rel="noreferrer"
                        target="_blank"
                        title={page.url}
                      >
                        {page.url}
                        <span className="sr-only"> (откроется в новой вкладке)</span>
                      </a>
                    ) : (
                      <span className="min-w-0 break-all text-sm text-stone-300" title={page.url}>
                        {page.url}
                      </span>
                    )}
                    {page.latestSnapshot ? (
                      <StatusBadge tone={page.latestSnapshot.isIndexable ? 'progress' : 'warning'}>
                        {page.latestSnapshot.httpStatus ?? 'Нет HTTP-статуса'} ·{' '}
                        {page.latestSnapshot.isIndexable ? 'Индексируема' : 'Не индексируема'}
                      </StatusBadge>
                    ) : (
                      <StatusBadge>Ожидает проверки</StatusBadge>
                    )}
                  </div>
                  {page.latestSnapshot?.title ? (
                    <p className="mt-1 line-clamp-2 text-sm text-stone-400">
                      {page.latestSnapshot.title}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
