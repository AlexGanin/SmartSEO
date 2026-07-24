'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { loginRequestSchema, type LoginRequest } from '@smart-seo/contracts';
import { Button, Field, Input } from '@smart-seo/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Route } from 'next';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { api, ApiClientError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

function safeInternalDestination(requestedPath: string | null): Route {
  if (requestedPath === null || !requestedPath.startsWith('/') || requestedPath.includes('\\')) {
    return '/dashboard';
  }
  try {
    const destination = new URL(requestedPath, window.location.origin);
    if (destination.origin !== window.location.origin) {
      return '/dashboard';
    }
    return `${destination.pathname}${destination.search}${destination.hash}` as Route;
  } catch {
    return '/dashboard';
  }
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [isHydrated, setIsHydrated] = useState(false);
  const form = useForm<LoginRequest>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { email: '', password: '' },
  });
  const login = useMutation({
    mutationFn: api.login,
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.auth, data);
      router.replace(safeInternalDestination(searchParams.get('next')));
    },
  });

  useEffect(() => {
    const hydrationTask = window.setTimeout(() => setIsHydrated(true), 0);
    return () => window.clearTimeout(hydrationTask);
  }, []);

  const serverMessage =
    login.error instanceof ApiClientError
      ? login.error.message
      : login.isError
        ? 'Не удалось связаться с сервером. Повторите попытку.'
        : null;

  return (
    <form
      className="space-y-5"
      method="post"
      noValidate
      onSubmit={form.handleSubmit((values) => login.mutate(values))}
    >
      <Field error={form.formState.errors.email?.message} label="Электронная почта" name="email">
        <Input
          {...form.register('email')}
          aria-describedby={form.formState.errors.email ? 'email-description' : undefined}
          aria-invalid={Boolean(form.formState.errors.email)}
          autoComplete="username"
          id="email"
          inputMode="email"
          placeholder="owner@example.ru"
          type="email"
        />
      </Field>
      <Field error={form.formState.errors.password?.message} label="Пароль" name="password">
        <Input
          {...form.register('password')}
          aria-describedby={form.formState.errors.password ? 'password-description' : undefined}
          aria-invalid={Boolean(form.formState.errors.password)}
          autoComplete="current-password"
          id="password"
          type="password"
        />
      </Field>
      {serverMessage ? (
        <div
          className="rounded-xl border border-rose-300/20 bg-rose-300/10 px-4 py-3 text-sm text-rose-200"
          role="alert"
        >
          {serverMessage}
        </div>
      ) : null}
      <Button className="w-full" disabled={!isHydrated || login.isPending} size="lg" type="submit">
        {login.isPending ? 'Входим…' : 'Войти'}
      </Button>
    </form>
  );
}
