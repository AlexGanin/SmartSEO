import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import './globals.css';
import { Providers } from '@/components/providers';

export const metadata: Metadata = {
  title: {
    default: 'Smart SEO',
    template: '%s · Smart SEO',
  },
  description:
    'Smart SEO — единый контур для технического аудита, индексации и мониторинга позиций сайта.',
};

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#07110f',
};

interface RootLayoutProps {
  children: ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="ru">
      <body>
        <a
          className="sr-only z-50 rounded-lg bg-emerald-300 px-4 py-2 text-emerald-950 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
          href="#main-content"
        >
          Перейти к содержимому
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
