import type { Metadata } from 'next';
import { Suspense } from 'react';

import { PageHeading } from '@/components/page-heading';
import { PagesTable } from '@/components/pages-table';
import { SiteNavigation } from '@/components/site-navigation';
import { LoadingPanel } from '@/components/state-panel';

export const metadata: Metadata = { title: 'Страницы сайта' };

export default async function PagesPage({ params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = await params;
  return (
    <>
      <SiteNavigation siteId={siteId} />
      <PageHeading
        description="Серверная выборка известных URL. Фильтры и колонки сохраняются в адресе."
        eyebrow="Технический аудит"
        title="Страницы"
      />
      <Suspense fallback={<LoadingPanel label="Загружаем страницы" />}>
        <PagesTable siteId={siteId} />
      </Suspense>
    </>
  );
}
