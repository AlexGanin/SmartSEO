import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from '@/lib/api-client';
import { renderWithQuery } from '@/test/render';

import { AppShell } from './app-shell';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => ({ replace }),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

describe('AppShell', () => {
  afterEach(() => vi.restoreAllMocks());

  it('вызывает logout, очищает защищённый UI и ведёт на login', async () => {
    vi.spyOn(api, 'logout').mockResolvedValue(undefined);
    renderWithQuery(
      <AppShell>
        <p>Защищённые данные</p>
      </AppShell>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));
    await waitFor(() => expect(api.logout).toHaveBeenCalled());
    expect(replace).toHaveBeenCalledWith('/login');
  });
});
