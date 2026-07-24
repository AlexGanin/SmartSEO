'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  updateSiteRequestSchema,
  type SiteView,
  type UpdateSiteRequest,
} from '@smart-seo/contracts';
import { Button, Field, Input, Select } from '@smart-seo/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';

import { api, ApiClientError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

export function SiteBasicsForm({ site }: { site: SiteView }) {
  const queryClient = useQueryClient();
  const form = useForm<UpdateSiteRequest>({
    resolver: zodResolver(updateSiteRequestSchema),
    defaultValues: { name: site.name, baseUrl: site.baseUrl, status: site.status },
  });
  const update = useMutation({
    mutationFn: (values: UpdateSiteRequest) => api.updateSite(site.id, values),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.site(site.id), saved);
      void queryClient.invalidateQueries({ queryKey: queryKeys.sites(site.projectId) });
      form.reset({ name: saved.name, baseUrl: saved.baseUrl, status: saved.status });
    },
  });
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={form.handleSubmit((values) => update.mutate(values))}
    >
      <Field error={form.formState.errors.name?.message} label="Название" name="site-name">
        <Input {...form.register('name')} id="site-name" />
      </Field>
      <Field error={form.formState.errors.baseUrl?.message} label="Базовый URL" name="site-url">
        <Input {...form.register('baseUrl')} id="site-url" type="url" />
      </Field>
      <Field error={form.formState.errors.status?.message} label="Статус" name="site-status">
        <Select {...form.register('status')} id="site-status">
          <option value="ACTIVE">Активен</option>
          <option value="PAUSED">Приостановлен</option>
          <option value="ERROR">Ошибка</option>
        </Select>
      </Field>
      {update.isError ? (
        <p className="text-sm text-rose-300" role="alert">
          {update.error instanceof ApiClientError
            ? update.error.message
            : 'Не удалось обновить сайт.'}
        </p>
      ) : null}
      {update.isSuccess ? (
        <p className="text-sm text-emerald-300" role="status">
          Сайт обновлён.
        </p>
      ) : null}
      <Button disabled={update.isPending} type="submit">
        {update.isPending ? 'Сохраняем…' : 'Сохранить'}
      </Button>
    </form>
  );
}
