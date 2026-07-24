'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  createProjectRequestSchema,
  type ProjectView,
  type UpdateProjectRequest,
  updateProjectRequestSchema,
} from '@smart-seo/contracts';
import { Button, Field, Input, Select, Textarea } from '@smart-seo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';

import { api, ApiClientError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { canWrite } from '@/lib/roles';

import { StatePanel } from './state-panel';

export function ProjectForm({ project }: { project?: ProjectView }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const auth = useQuery({ queryKey: queryKeys.auth, queryFn: api.me });
  const workspace = project
    ? auth.data?.workspaces.find((item) => item.id === project.workspaceId)
    : auth.data?.workspaces[0];
  const form = useForm<UpdateProjectRequest>({
    resolver: zodResolver(project ? updateProjectRequestSchema : createProjectRequestSchema),
    defaultValues: project
      ? {
          name: project.name,
          description: project.description,
          status: project.status,
        }
      : { name: '', description: null },
  });
  const mutation = useMutation({
    mutationFn: (values: UpdateProjectRequest) =>
      project
        ? api.updateProject(project.id, updateProjectRequestSchema.parse(values))
        : workspace
          ? api.createProject(workspace.id, createProjectRequestSchema.parse(values))
          : Promise.reject(new Error('Workspace is required')),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects(saved.workspaceId) });
      queryClient.setQueryData(queryKeys.project(saved.id), saved);
      router.push(`/projects/${saved.id}`);
    },
  });

  if (!workspace || !canWrite(workspace.role)) {
    return (
      <StatePanel
        description="Для создания и изменения проектов нужна роль владельца или администратора."
        kind="permission"
        title="Недостаточно прав"
      />
    );
  }

  return (
    <form
      className="max-w-2xl space-y-5"
      noValidate
      onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
    >
      <Field error={form.formState.errors.name?.message} label="Название" name="name">
        <Input
          {...form.register('name')}
          aria-describedby={form.formState.errors.name ? 'name-description' : undefined}
          aria-invalid={Boolean(form.formState.errors.name)}
          autoFocus
          id="name"
          placeholder="Например, Интернет-магазин"
        />
      </Field>
      <Field
        error={form.formState.errors.description?.message}
        hint="До 2 000 символов"
        label="Описание"
        name="description"
      >
        <Textarea
          {...form.register('description', {
            setValueAs: (value: unknown) =>
              typeof value === 'string' && value.trim() ? value : null,
          })}
          aria-describedby="description-description"
          id="description"
          placeholder="Что входит в проект и кто за него отвечает"
        />
      </Field>
      {project ? (
        <Field error={form.formState.errors.status?.message} label="Статус" name="project-status">
          <Select {...form.register('status')} id="project-status">
            <option value="ACTIVE">Активен</option>
            <option value="PAUSED">Приостановлен</option>
            <option value="ARCHIVED">В архиве</option>
          </Select>
        </Field>
      ) : null}
      {mutation.isError ? (
        <p
          className="rounded-xl border border-rose-300/20 bg-rose-300/10 p-3 text-sm text-rose-200"
          role="alert"
        >
          {mutation.error instanceof ApiClientError
            ? mutation.error.message
            : 'Не удалось сохранить проект.'}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button disabled={mutation.isPending} type="submit">
          {mutation.isPending ? 'Сохраняем…' : project ? 'Сохранить проект' : 'Создать проект'}
        </Button>
        <Button onClick={() => router.back()} variant="secondary">
          Отмена
        </Button>
      </div>
    </form>
  );
}
