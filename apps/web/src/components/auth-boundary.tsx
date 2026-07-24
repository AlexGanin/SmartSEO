'use client';

import { useQuery } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { api, ApiClientError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

import { LoadingPanel, StatePanel } from './state-panel';

export function AuthBoundary({
  children,
  redirectOnUnauthorized = true,
}: {
  children: ReactNode;
  redirectOnUnauthorized?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const auth = useQuery({ queryKey: queryKeys.auth, queryFn: api.me });

  useEffect(() => {
    if (
      redirectOnUnauthorized &&
      auth.error instanceof ApiClientError &&
      auth.error.status === 401
    ) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [auth.error, pathname, redirectOnUnauthorized, router]);

  if (auth.isPending) return <LoadingPanel label="Проверяем сессию" />;
  if (auth.isError) {
    if (auth.error instanceof ApiClientError && auth.error.status === 401) {
      return <LoadingPanel label="Переходим на страницу входа" />;
    }
    return (
      <StatePanel
        actionLabel="Повторить"
        description="Не удалось проверить сессию. Проверьте соединение с API."
        kind="error"
        onAction={() => void auth.refetch()}
        title="Сервис временно недоступен"
      />
    );
  }
  return children;
}
