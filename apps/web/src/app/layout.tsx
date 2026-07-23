import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import './globals.css';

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
      <body>{children}</body>
    </html>
  );
}
