import { Panel, StatusBadge } from '@smart-seo/ui';
import type { Metadata } from 'next';
import { SearchCheck } from 'lucide-react';
import { Suspense } from 'react';

import { LoginForm } from '@/components/login-form';

export const metadata: Metadata = { title: 'Вход' };

export default function LoginPage() {
  return (
    <main
      className="relative grid min-h-screen place-items-center overflow-hidden px-4 py-10"
      id="main-content"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(110,231,183,.12),transparent_30%),radial-gradient(circle_at_85%_85%,rgba(45,212,191,.08),transparent_28%)]"
      />
      <div className="relative w-full max-w-md">
        <div className="mb-7 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-emerald-300/10 text-emerald-200">
            <SearchCheck aria-hidden="true" className="size-5" />
          </span>
          <span className="font-semibold tracking-wide">Smart SEO</span>
        </div>
        <Panel className="p-6 sm:p-8">
          <StatusBadge tone="progress">Защищённая область</StatusBadge>
          <h1 className="mt-6 text-3xl font-semibold tracking-tight">Вход в систему</h1>
          <p className="mt-2 text-sm leading-6 text-stone-400">
            Используйте учётную запись владельца, созданную командой seed.
          </p>
          <div className="mt-7">
            <Suspense fallback={<p className="text-sm text-stone-400">Подготавливаем форму…</p>}>
              <LoginForm />
            </Suspense>
          </div>
        </Panel>
        <p className="mt-5 text-center text-xs leading-5 text-stone-600">
          Публичная регистрация отключена. Токены хранятся только в HttpOnly cookie.
        </p>
      </div>
    </main>
  );
}
