'use client';

import { ClipboardList, FileText, Gauge, Settings2 } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const items = [
  { segment: 'overview', label: 'Обзор', icon: Gauge },
  { segment: 'pages', label: 'Страницы', icon: FileText },
  { segment: 'crawls', label: 'Сканирования', icon: ClipboardList },
  { segment: 'settings', label: 'Настройки', icon: Settings2 },
] as const;

export function SiteNavigation({ siteId }: { siteId: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Разделы сайта" className="mb-6 overflow-x-auto">
      <ul className="flex min-w-max gap-1 rounded-xl border border-white/10 bg-white/[0.025] p-1">
        {items.map(({ segment, label, icon: Icon }) => {
          const href = `/sites/${siteId}/${segment}` as Route;
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={segment}>
              <Link
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm ${
                  active
                    ? 'bg-emerald-300/10 text-emerald-200'
                    : 'text-stone-400 hover:bg-white/5 hover:text-stone-100'
                }`}
                href={href}
              >
                <Icon aria-hidden="true" className="size-4" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
