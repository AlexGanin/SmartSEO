'use client';

import { Button } from '@smart-seo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderKanban, Gauge, LogOut, Menu, SearchCheck, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { roleLabels } from '@/lib/roles';

import { AuthBoundary } from './auth-boundary';

const navigation = [
  { href: '/dashboard', label: 'Обзор', icon: Gauge },
  { href: '/projects', label: 'Проекты', icon: FolderKanban },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const auth = useQuery({ queryKey: queryKeys.auth, queryFn: api.me });
  const logout = useMutation({
    mutationFn: api.logout,
    onMutate: () => setIsLoggingOut(true),
    onError: () => setIsLoggingOut(false),
    onSuccess: () => {
      router.replace('/login');
      queryClient.clear();
    },
  });
  const workspace = auth.data?.workspaces[0];

  return (
    <AuthBoundary redirectOnUnauthorized={!isLoggingOut}>
      <div className="min-h-screen bg-[#07110f] text-stone-100 lg:grid lg:grid-cols-[16rem_1fr]">
        <aside
          className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-white/10 bg-[#081410] p-4 transition-transform lg:static lg:translate-x-0 ${
            open ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex h-14 items-center justify-between px-2">
            <Link className="flex items-center gap-3 font-semibold" href="/dashboard">
              <span className="grid size-9 place-items-center rounded-xl bg-emerald-300/10 text-emerald-200">
                <SearchCheck aria-hidden="true" className="size-5" />
              </span>
              Smart SEO
            </Link>
            <button
              aria-label="Закрыть меню"
              className="rounded-lg p-2 text-stone-400 hover:bg-white/5 lg:hidden"
              onClick={() => setOpen(false)}
              type="button"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          <nav aria-label="Основная навигация" className="mt-8 space-y-1">
            {navigation.map(({ href, icon: Icon, label }) => {
              const active =
                pathname === href || (href !== '/dashboard' && pathname.startsWith(href));
              return (
                <Link
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                    active
                      ? 'bg-emerald-300/10 text-emerald-200'
                      : 'text-stone-400 hover:bg-white/5 hover:text-stone-100'
                  }`}
                  href={href}
                  key={href}
                  onClick={() => setOpen(false)}
                >
                  <Icon aria-hidden="true" className="size-4" />
                  {label}
                </Link>
              );
            })}
          </nav>
          <div className="mt-auto border-t border-white/10 pt-4">
            <p className="truncate px-2 text-sm font-medium">
              {auth.data?.user.name ?? auth.data?.user.email}
            </p>
            <p className="mt-1 truncate px-2 text-xs text-stone-400">
              {workspace ? `${workspace.name} · ${roleLabels[workspace.role]}` : 'Нет workspace'}
            </p>
            <Button
              className="mt-4 w-full justify-start"
              disabled={logout.isPending}
              onClick={() => logout.mutate()}
              variant="ghost"
            >
              <LogOut aria-hidden="true" className="size-4" />
              {logout.isPending ? 'Выходим…' : 'Выйти'}
            </Button>
            {logout.isError ? (
              <p className="mt-2 px-2 text-xs text-rose-300" role="alert">
                Не удалось выйти. Повторите попытку.
              </p>
            ) : null}
          </div>
        </aside>
        {open ? (
          <button
            aria-label="Закрыть меню"
            className="fixed inset-0 z-30 bg-black/60 lg:hidden"
            onClick={() => setOpen(false)}
            type="button"
          />
        ) : null}
        <div className="min-w-0">
          <header className="sticky top-0 z-20 flex h-16 items-center gap-4 border-b border-white/10 bg-[#07110f]/90 px-4 backdrop-blur sm:px-6 lg:px-8">
            <button
              aria-expanded={open}
              aria-label="Открыть меню"
              className="rounded-lg p-2 text-stone-300 hover:bg-white/5 lg:hidden"
              onClick={() => setOpen(true)}
              type="button"
            >
              <Menu aria-hidden="true" className="size-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {workspace?.name ?? 'Рабочее пространство'}
              </p>
              <p className="text-xs text-stone-400">Технический аудит и мониторинг</p>
            </div>
          </header>
          <main className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8" id="main-content">
            {children}
          </main>
        </div>
      </div>
    </AuthBoundary>
  );
}
