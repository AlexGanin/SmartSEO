import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api, ApiClientError } from '@/lib/api-client';
import { ownerAuth, renderWithQuery } from '@/test/render';

import { LoginForm } from './login-form';

const replace = vi.fn();
const searchParams = vi.fn(() => new URLSearchParams());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => searchParams(),
}));

async function submitLogin(): Promise<void> {
  const button = screen.getByRole('button', { name: 'Войти' });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

describe('LoginForm', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    replace.mockReset();
    searchParams.mockReturnValue(new URLSearchParams());
  });

  it('показывает ошибки обязательных полей без запроса к API', async () => {
    const login = vi.spyOn(api, 'login');
    renderWithQuery(<LoginForm />, { auth: undefined });
    await submitLogin();
    expect(await screen.findByText(/invalid email address/i)).toBeInTheDocument();
    expect(screen.getByText('Введите пароль')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('сохраняет auth-ответ в query cache и открывает dashboard', async () => {
    vi.spyOn(api, 'login').mockResolvedValue(ownerAuth);
    renderWithQuery(<LoginForm />, { auth: undefined });
    fireEvent.change(screen.getByLabelText('Электронная почта'), {
      target: { value: 'OWNER@example.ru' },
    });
    fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'secret-password' } });
    await submitLogin();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'));
    expect(vi.mocked(api.login).mock.calls[0]?.[0]).toEqual({
      email: 'owner@example.ru',
      password: 'secret-password',
    });
  });

  it('показывает безопасное сообщение API при неверных данных', async () => {
    vi.spyOn(api, 'login').mockRejectedValue(
      new ApiClientError('Неверная почта или пароль', 'INVALID_CREDENTIALS', 401),
    );
    renderWithQuery(<LoginForm />, { auth: undefined });
    fireEvent.change(screen.getByLabelText('Электронная почта'), {
      target: { value: 'owner@example.ru' },
    });
    fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'wrong' } });
    await submitLogin();
    expect(await screen.findByRole('alert')).toHaveTextContent('Неверная почта или пароль');
  });

  it('rejects a backslash-based cross-origin next destination after login', async () => {
    searchParams.mockReturnValue(new URLSearchParams({ next: '/\\evil.example/path' }));
    vi.spyOn(api, 'login').mockResolvedValue(ownerAuth);
    renderWithQuery(<LoginForm />, { auth: undefined });
    fireEvent.change(screen.getByLabelText('Электронная почта'), {
      target: { value: 'owner@example.ru' },
    });
    fireEvent.change(screen.getByLabelText('Пароль'), {
      target: { value: 'secret-password' },
    });
    await submitLogin();

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'));
  });
});
