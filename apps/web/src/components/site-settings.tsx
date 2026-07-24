'use client';

import {
  updateSiteSettingsRequestSchema,
  type SiteSettingsView,
  type UpdateSiteSettingsRequest,
} from '@smart-seo/contracts';
import { Button, Field, Input, Panel, Textarea } from '@smart-seo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useForm } from 'react-hook-form';

import { api, ApiClientError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { canWrite } from '@/lib/roles';
import { formatDate, scheduleLabels } from '@/lib/audit-format';

import { PageHeading } from './page-heading';
import { SiteNavigation } from './site-navigation';
import { LoadingPanel, StatePanel } from './state-panel';

type SettingsFormValues = Omit<
  UpdateSiteSettingsRequest,
  'allowedHosts' | 'excludedPathPatterns' | 'ignoredQueryParams'
> & {
  allowedHosts: string;
  excludedPathPatterns: string;
  ignoredQueryParams: string;
};

function toLines(values: string[]): string {
  return values.join('\n');
}

function fromLines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function defaults(settings: SiteSettingsView): SettingsFormValues {
  return {
    crawlEnabled: settings.crawlEnabled,
    scheduleCron: settings.scheduleCron,
    maxPages: settings.maxPages,
    maxDepth: settings.maxDepth,
    requestsPerSecond: settings.requestsPerSecond,
    concurrency: settings.concurrency,
    requestTimeoutMs: settings.requestTimeoutMs,
    respectRobotsTxt: settings.respectRobotsTxt,
    followSubdomains: settings.followSubdomains,
    allowedHosts: toLines(settings.allowedHosts),
    excludedPathPatterns: toLines(settings.excludedPathPatterns),
    ignoredQueryParams: toLines(settings.ignoredQueryParams),
    userAgent: settings.userAgent,
  };
}

function SettingsForm({ settings }: { settings: SiteSettingsView }) {
  const queryClient = useQueryClient();
  const form = useForm<SettingsFormValues>({ defaultValues: defaults(settings) });
  const update = useMutation({
    mutationFn: (values: SettingsFormValues) => {
      const payload = updateSiteSettingsRequestSchema.parse({
        ...values,
        scheduleCron: values.scheduleCron?.trim() || null,
        allowedHosts: fromLines(values.allowedHosts),
        excludedPathPatterns: fromLines(values.excludedPathPatterns),
        ignoredQueryParams: fromLines(values.ignoredQueryParams),
        respectRobotsTxt: true,
      });
      return api.updateSiteSettings(settings.siteId, payload);
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.siteSettings(settings.siteId), saved);
      form.reset(defaults(saved));
    },
  });

  return (
    <form
      className="space-y-7"
      noValidate
      onSubmit={form.handleSubmit((values) => update.mutate(values))}
    >
      <fieldset className="space-y-4">
        <legend className="text-base font-semibold">Режим обхода</legend>
        <label className="flex items-start gap-3 rounded-xl border border-white/10 p-4">
          <input
            className="mt-1 size-4 accent-emerald-300"
            type="checkbox"
            {...form.register('crawlEnabled')}
          />
          <span>
            <span className="block text-sm font-medium">Обход разрешён</span>
            <span className="mt-1 block text-xs text-stone-400">
              Если выключить обход, новые плановые запуски создаваться не будут.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-xl border border-white/10 p-4">
          <input
            className="mt-1 size-4 accent-emerald-300"
            type="checkbox"
            {...form.register('followSubdomains')}
          />
          <span>
            <span className="block text-sm font-medium">Следовать по поддоменам</span>
            <span className="mt-1 block text-xs text-stone-400">
              Разрешённые host всё равно задаются явно.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-xl border border-white/10 p-4 opacity-80">
          <input
            checked
            disabled
            className="mt-1 size-4 accent-emerald-300"
            readOnly
            type="checkbox"
          />
          <span>
            <span className="block text-sm font-medium">Соблюдать robots.txt</span>
            <span className="mt-1 block text-xs text-stone-400">
              Обязательная защита; отключение в production недоступно.
            </span>
          </span>
        </label>
      </fieldset>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Максимум страниц" name="maxPages">
          <Input
            id="maxPages"
            min={1}
            max={1_000_000}
            type="number"
            {...form.register('maxPages', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Максимальная глубина" name="maxDepth">
          <Input
            id="maxDepth"
            min={0}
            max={100}
            type="number"
            {...form.register('maxDepth', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Запросов в секунду" name="requestsPerSecond">
          <Input
            id="requestsPerSecond"
            min={0.1}
            max={100}
            step={0.1}
            type="number"
            {...form.register('requestsPerSecond', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Параллельные запросы" name="concurrency">
          <Input
            id="concurrency"
            min={1}
            max={100}
            type="number"
            {...form.register('concurrency', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Таймаут запроса, мс" name="requestTimeoutMs">
          <Input
            id="requestTimeoutMs"
            min={1_000}
            max={120_000}
            step={1_000}
            type="number"
            {...form.register('requestTimeoutMs', { valueAsNumber: true })}
          />
        </Field>
        <Field hint="Например: 0 3 * * *" label="Расписание cron" name="scheduleCron">
          <Input id="scheduleCron" placeholder="Не задано" {...form.register('scheduleCron')} />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              onClick={() => form.setValue('scheduleCron', '0 3 * * *', { shouldDirty: true })}
              type="button"
              variant="secondary"
            >
              Ежедневно в 03:00
            </Button>
            <Button
              onClick={() => form.setValue('scheduleCron', '0 3 * * 1', { shouldDirty: true })}
              type="button"
              variant="secondary"
            >
              По понедельникам
            </Button>
            <Button
              onClick={() => form.setValue('scheduleCron', null, { shouldDirty: true })}
              type="button"
              variant="ghost"
            >
              Убрать расписание
            </Button>
          </div>
        </Field>
      </div>
      <Field hint="По одному host на строку" label="Разрешённые host" name="allowedHosts">
        <Textarea id="allowedHosts" {...form.register('allowedHosts')} />
      </Field>
      <Field
        hint="По одному шаблону на строку"
        label="Исключённые пути"
        name="excludedPathPatterns"
      >
        <Textarea id="excludedPathPatterns" {...form.register('excludedPathPatterns')} />
      </Field>
      <Field
        hint="По одному параметру на строку"
        label="Игнорируемые query-параметры"
        name="ignoredQueryParams"
      >
        <Textarea id="ignoredQueryParams" {...form.register('ignoredQueryParams')} />
      </Field>
      <Field label="User-Agent" name="userAgent">
        <Input id="userAgent" {...form.register('userAgent')} />
      </Field>
      {update.isError ? (
        <p
          className="rounded-xl border border-rose-300/20 bg-rose-300/10 p-3 text-sm text-rose-200"
          role="alert"
        >
          {update.error instanceof ApiClientError
            ? update.error.message
            : 'Не удалось сохранить настройки.'}
        </p>
      ) : null}
      {update.isSuccess ? (
        <div className="text-sm text-emerald-300" role="status">
          <p>Настройки сохранены и подтверждены сервером.</p>
          <p className="mt-1">
            Состояние расписания: {scheduleLabels[update.data.scheduleStatus]}.
          </p>
        </div>
      ) : null}
      <Button disabled={update.isPending} type="submit">
        {update.isPending ? 'Сохраняем…' : 'Сохранить настройки'}
      </Button>
    </form>
  );
}

export function SiteSettings({ siteId }: { siteId: string }) {
  const auth = useQuery({ queryKey: queryKeys.auth, queryFn: api.me });
  const site = useQuery({ queryKey: queryKeys.site(siteId), queryFn: () => api.site(siteId) });
  const settings = useQuery({
    queryKey: queryKeys.siteSettings(siteId),
    queryFn: () => api.siteSettings(siteId),
  });
  const workspace = auth.data?.workspaces.find((item) => item.id === site.data?.workspaceId);

  if (site.isPending || settings.isPending) return <LoadingPanel label="Загружаем настройки" />;
  if (site.isError || settings.isError) {
    return (
      <StatePanel
        actionLabel="Повторить"
        description="Настройки не найдены, недоступны или API временно не отвечает."
        kind="error"
        onAction={() => {
          void site.refetch();
          void settings.refetch();
        }}
        title="Не удалось загрузить настройки"
      />
    );
  }
  return (
    <>
      <SiteNavigation siteId={siteId} />
      <PageHeading
        actions={
          <Link
            className="text-sm text-emerald-300 hover:text-emerald-200"
            href={`/sites/${siteId}/overview`}
          >
            Вернуться к обзору
          </Link>
        }
        description="Лимиты и расписание применяются worker-процессом независимо от открытого браузера."
        eyebrow={site.data.name}
        title="Настройки обхода"
      />
      {workspace && canWrite(workspace.role) ? (
        <div className="max-w-3xl space-y-5">
          <Panel className="p-5">
            <h2 className="font-semibold">Состояние расписания</h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-stone-400">Статус</dt>
                <dd className="mt-1">{scheduleLabels[settings.data.scheduleStatus]}</dd>
              </div>
              <div>
                <dt className="text-stone-400">Часовой пояс workspace</dt>
                <dd className="mt-1">{settings.data.timezone}</dd>
              </div>
              <div>
                <dt className="text-stone-400">Следующий запуск</dt>
                <dd className="mt-1">
                  {formatDate(settings.data.scheduleNextRunAt, settings.data.timezone)}
                </dd>
              </div>
              <div>
                <dt className="text-stone-400">Ошибка регистрации</dt>
                <dd className="mt-1">{settings.data.scheduleErrorCode ?? 'Нет'}</dd>
              </div>
            </dl>
            <p className="mt-3 text-sm text-stone-400">
              Cron интерпретируется в часовом поясе workspace. Сервер проверяет выражение и
              минимальную частоту; frontend не может обойти эти ограничения.
            </p>
          </Panel>
          <Panel className="p-5 sm:p-7">
            <SettingsForm settings={settings.data} />
          </Panel>
        </div>
      ) : (
        <StatePanel
          description="Настройки могут изменять только владелец и администратор workspace."
          kind="permission"
          title="Только просмотр"
        />
      )}
    </>
  );
}
