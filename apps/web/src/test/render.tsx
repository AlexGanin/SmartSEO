import type { AuthView } from '@smart-seo/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';

import { queryKeys } from '@/lib/query-keys';

export const ownerAuth: AuthView = {
  user: {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'owner@example.ru',
    name: 'Анна',
    createdAt: '2026-07-23T08:00:00+00:00',
    updatedAt: '2026-07-23T08:00:00+00:00',
  },
  workspaces: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Основное пространство',
      slug: 'main',
      timezone: 'Europe/Moscow',
      role: 'OWNER',
      createdAt: '2026-07-23T08:00:00+00:00',
      updatedAt: '2026-07-23T08:00:00+00:00',
    },
  ],
};

export function renderWithQuery(
  ui: ReactElement,
  { auth = ownerAuth }: { auth?: AuthView | undefined } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  if (auth) queryClient.setQueryData(queryKeys.auth, auth);
  return {
    queryClient,
    ...render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>),
  };
}
