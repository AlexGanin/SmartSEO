'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { createSiteRequestSchema, type CreateSiteRequest } from '@smart-seo/contracts';
import { Button, Field, Input } from '@smart-seo/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';

import { api, ApiClientError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

export function SiteForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const form = useForm<CreateSiteRequest>({
    resolver: zodResolver(createSiteRequestSchema),
    defaultValues: { name: '', baseUrl: '' },
  });
  const createSite = useMutation({
    mutationFn: (values: CreateSiteRequest) => api.createSite(projectId, values),
    onSuccess: async (site) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.sites(projectId) });
      router.push(`/sites/${site.id}/overview`);
    },
  });
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={form.handleSubmit((values) => createSite.mutate(values))}
    >
      <Field error={form.formState.errors.name?.message} label="Название сайта" name="site-name">
        <Input
          {...form.register('name')}
          aria-describedby={form.formState.errors.name ? 'site-name-description' : undefined}
          aria-invalid={Boolean(form.formState.errors.name)}
          id="site-name"
          placeholder="Основной сайт"
        />
      </Field>
      <Field
        error={form.formState.errors.baseUrl?.message}
        hint="Только http:// или https://, без логина и пароля в адресе"
        label="Адрес сайта"
        name="base-url"
      >
        <Input
          {...form.register('baseUrl')}
          aria-describedby="base-url-description"
          aria-invalid={Boolean(form.formState.errors.baseUrl)}
          autoCapitalize="none"
          id="base-url"
          inputMode="url"
          placeholder="https://example.ru"
          type="url"
        />
      </Field>
      {createSite.isError ? (
        <p
          className="rounded-xl border border-rose-300/20 bg-rose-300/10 p-3 text-sm text-rose-200"
          role="alert"
        >
          {createSite.error instanceof ApiClientError
            ? createSite.error.message
            : 'Не удалось добавить сайт.'}
        </p>
      ) : null}
      <Button disabled={createSite.isPending} type="submit">
        {createSite.isPending ? 'Добавляем…' : 'Добавить сайт'}
      </Button>
    </form>
  );
}
