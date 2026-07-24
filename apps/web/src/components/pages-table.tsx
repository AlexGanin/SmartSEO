'use client';

import {
  pageAuditListQuerySchema,
  type PageAuditListItem,
  type PageAuditListQuery,
} from '@smart-seo/contracts';
import { Button, Input, Panel, Select, StatusBadge } from '@smart-seo/ui';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from '@tanstack/react-table';
import { useQuery } from '@tanstack/react-query';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';

import { formatDate, reasonLabels, sourceLabels } from '@/lib/audit-format';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

import { LoadingPanel, StatePanel } from './state-panel';

const columnIds = [
  'url',
  'httpStatus',
  'title',
  'isIndexable',
  'reasons',
  'source',
  'canonical',
  'lastCheckedAt',
  'error',
] as const;
type ColumnId = (typeof columnIds)[number];
const defaultVisible = new Set<ColumnId>(columnIds);

export function parsePagesUrl(params: URLSearchParams): {
  query: PageAuditListQuery;
  visible: ColumnId[];
} {
  const candidate = Object.fromEntries(
    [
      'cursor',
      'limit',
      'search',
      'sort',
      'order',
      'httpStatusGroup',
      'httpStatus',
      'isIndexable',
      'discoverySource',
      'hasError',
      'hasNoindex',
      'robotsAllowed',
      'canonicalToOther',
    ]
      .filter((key) => params.has(key))
      .map((key) => [key, params.get(key)]),
  );
  const parsed = pageAuditListQuerySchema.safeParse(candidate);
  const query = parsed.success
    ? parsed.data
    : pageAuditListQuerySchema.parse({ limit: 50, sort: 'lastCheckedAt', order: 'desc' });
  const requested = params
    .get('columns')
    ?.split(',')
    .filter((value): value is ColumnId => columnIds.includes(value as ColumnId));
  return { query, visible: requested?.length ? [...new Set(requested)] : [...defaultVisible] };
}

const helper = createColumnHelper<PageAuditListItem>();

function columns(siteId: string, timezone: string) {
  return [
    helper.accessor('url', {
      id: 'url',
      header: 'URL',
      cell: ({ row, getValue }) => (
        <Link
          className="block max-w-[36rem] break-all text-emerald-300 hover:underline"
          href={`/sites/${siteId}/pages/${row.original.id}` as Route}
          title={getValue()}
        >
          {getValue()}
        </Link>
      ),
    }),
    helper.accessor('httpStatus', {
      id: 'httpStatus',
      header: 'HTTP',
      cell: ({ getValue }) => getValue() ?? '—',
    }),
    helper.accessor('title', {
      id: 'title',
      header: 'Title',
      cell: ({ getValue }) => getValue() ?? '—',
    }),
    helper.accessor('isIndexable', {
      id: 'isIndexable',
      header: 'Техническая индексируемость',
      cell: ({ getValue }) =>
        getValue() === null ? (
          'Нет данных'
        ) : (
          <StatusBadge tone={getValue() ? 'progress' : 'warning'}>
            {getValue() ? 'Индексируема' : 'Не индексируема'}
          </StatusBadge>
        ),
    }),
    helper.accessor('indexabilityReasons', {
      id: 'reasons',
      header: 'Причины',
      cell: ({ getValue }) =>
        getValue()
          .map((reason) => reasonLabels[reason])
          .join(', ') || '—',
    }),
    helper.accessor('discoverySource', {
      id: 'source',
      header: 'Источник',
      cell: ({ getValue }) => {
        const value = getValue();
        return value ? sourceLabels[value] : '—';
      },
    }),
    helper.accessor('canonicalUrl', {
      id: 'canonical',
      header: 'Canonical',
      cell: ({ getValue }) => (
        <span className="block max-w-80 break-all" title={getValue() ?? undefined}>
          {getValue() ?? '—'}
        </span>
      ),
    }),
    helper.accessor('lastCheckedAt', {
      id: 'lastCheckedAt',
      header: 'Проверено',
      cell: ({ getValue }) => formatDate(getValue(), timezone),
    }),
    helper.accessor('fetchErrorCode', {
      id: 'error',
      header: 'Ошибка загрузки',
      cell: ({ getValue }) =>
        getValue() ? <StatusBadge tone="danger">{getValue()}</StatusBadge> : 'Нет',
    }),
  ];
}

export function PagesTable({
  siteId,
  timezone: timezoneOverride,
}: {
  siteId: string;
  timezone?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const parsed = useMemo(() => parsePagesUrl(new URLSearchParams(searchParams)), [searchParams]);
  const [search, setSearch] = useState(parsed.query.search ?? '');
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const auth = useQuery({ queryKey: queryKeys.auth, queryFn: api.me });
  const site = useQuery({ queryKey: queryKeys.site(siteId), queryFn: () => api.site(siteId) });
  const timezone =
    timezoneOverride ??
    auth.data?.workspaces.find((workspace) => workspace.id === site.data?.workspaceId)?.timezone ??
    'Europe/Moscow';
  const query = parsed.query;
  const result = useQuery({
    queryKey: queryKeys.auditPages(siteId, query),
    queryFn: () => api.auditPages(siteId, query),
  });

  function update(values: Record<string, string | undefined>, resetCursor = true) {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (resetCursor) {
      next.delete('cursor');
      setCursorStack([]);
    }
    router.replace(`${pathname}?${next.toString()}` as Route, { scroll: false });
  }

  const visibility = Object.fromEntries(
    columnIds.map((id) => [id, parsed.visible.includes(id)]),
  ) as VisibilityState;
  const tableColumns = useMemo(() => columns(siteId, timezone), [siteId, timezone]);
  // TanStack Table intentionally returns callable table methods; React Compiler skips this hook.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: result.data?.items ?? [],
    columns: tableColumns,
    getCoreRowModel: getCoreRowModel(),
    state: { columnVisibility: visibility },
  });

  return (
    <div className="space-y-5">
      <Panel className="p-4">
        <form
          className="grid gap-3 lg:grid-cols-[minmax(16rem,1fr)_repeat(3,minmax(9rem,auto))]"
          onSubmit={(event) => {
            event.preventDefault();
            update({ search: search.trim() || undefined });
          }}
        >
          <label className="grid gap-1 text-sm">
            <span>Поиск по URL</span>
            <Input
              maxLength={512}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="example.ru/catalog"
              value={search}
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span>HTTP-статус</span>
            <Select
              onChange={(event) => update({ httpStatusGroup: event.target.value || undefined })}
              value={query.httpStatusGroup ?? ''}
            >
              <option value="">Все</option>
              {['2xx', '3xx', '4xx', '5xx'].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </Select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>Индексируемость</span>
            <Select
              onChange={(event) => update({ isIndexable: event.target.value || undefined })}
              value={query.isIndexable === undefined ? '' : String(query.isIndexable)}
            >
              <option value="">Все</option>
              <option value="true">Индексируемые</option>
              <option value="false">Не индексируемые</option>
            </Select>
          </label>
          <Button className="self-end" type="submit">
            Найти
          </Button>
        </form>
        <details className="mt-4">
          <summary className="cursor-pointer text-sm text-emerald-300">
            Дополнительные фильтры и колонки
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                ['hasError', 'Только с ошибкой'],
                ['hasNoindex', 'Только noindex'],
                ['robotsAllowed', 'Разрешены robots'],
                ['canonicalToOther', 'Canonical на другой URL'],
              ] as const
            ).map(([key, label]) => (
              <label className="grid gap-1 text-sm" key={key}>
                <span>{label}</span>
                <Select
                  onChange={(event) => update({ [key]: event.target.value || undefined })}
                  value={String(query[key as keyof PageAuditListQuery] ?? '')}
                >
                  <option value="">Все</option>
                  <option value="true">Да</option>
                  <option value="false">Нет</option>
                </Select>
              </label>
            ))}
            <label className="grid gap-1 text-sm">
              <span>Источник</span>
              <Select
                onChange={(event) => update({ discoverySource: event.target.value || undefined })}
                value={query.discoverySource ?? ''}
              >
                <option value="">Все</option>
                {Object.entries(sourceLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="grid gap-1 text-sm">
              <span>Сортировка</span>
              <Select onChange={(event) => update({ sort: event.target.value })} value={query.sort}>
                <option value="lastCheckedAt">Дата проверки</option>
                <option value="url">URL</option>
                <option value="httpStatus">HTTP-статус</option>
                <option value="firstDiscoveredAt">Первое обнаружение</option>
              </Select>
            </label>
            <label className="grid gap-1 text-sm">
              <span>Порядок</span>
              <Select
                onChange={(event) => update({ order: event.target.value })}
                value={query.order}
              >
                <option value="desc">По убыванию</option>
                <option value="asc">По возрастанию</option>
              </Select>
            </label>
          </div>
          <fieldset className="mt-4">
            <legend className="text-sm font-medium">Отображаемые колонки</legend>
            <div className="mt-2 flex flex-wrap gap-3">
              {columnIds.map((id) => (
                <label className="flex items-center gap-2 text-sm" key={id}>
                  <input
                    checked={parsed.visible.includes(id)}
                    onChange={(event) => {
                      const selected = event.target.checked
                        ? [...parsed.visible, id]
                        : parsed.visible.filter((value) => value !== id);
                      update({ columns: selected.length ? selected.join(',') : 'url' }, false);
                    }}
                    type="checkbox"
                  />
                  {id}
                </label>
              ))}
            </div>
          </fieldset>
        </details>
      </Panel>

      {result.isPending ? <LoadingPanel label="Загружаем страницы" /> : null}
      {result.isError ? (
        <StatePanel
          actionLabel="Повторить"
          description="Проверьте доступ или повторите запрос."
          kind="error"
          onAction={() => void result.refetch()}
          title="Не удалось загрузить страницы"
        />
      ) : null}
      {result.data && result.data.items.length === 0 ? (
        <StatePanel
          description="Измените фильтры или дождитесь завершения первого обхода."
          title="Страницы не найдены"
        />
      ) : null}
      {result.data && result.data.items.length > 0 ? (
        <Panel className="overflow-x-auto">
          <table className="w-full min-w-[72rem] border-collapse text-left text-sm">
            <caption className="sr-only">Известные страницы сайта</caption>
            <thead className="border-b border-white/10 text-stone-300">
              {table.getHeaderGroups().map((group) => (
                <tr key={group.id}>
                  {group.headers.map((header) => (
                    <th className="px-4 py-3 font-medium" key={header.id} scope="col">
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr className="border-b border-white/5 align-top last:border-0" key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <td className="px-4 py-3 text-stone-300" key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ) : null}
      {result.data ? (
        <nav aria-label="Пагинация страниц" className="flex justify-between gap-3">
          <Button
            disabled={!query.cursor || cursorStack.length === 0}
            onClick={() => {
              const stack = [...cursorStack];
              const previous = stack.pop();
              setCursorStack(stack);
              update({ cursor: previous }, false);
            }}
            variant="secondary"
          >
            Назад
          </Button>
          <Button
            disabled={!result.data.pageInfo.hasNextPage || !result.data.pageInfo.nextCursor}
            onClick={() => {
              if (!result.data.pageInfo.nextCursor) return;
              setCursorStack((current) => [...current, query.cursor ?? '']);
              update({ cursor: result.data.pageInfo.nextCursor ?? undefined }, false);
            }}
            variant="secondary"
          >
            Далее
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
