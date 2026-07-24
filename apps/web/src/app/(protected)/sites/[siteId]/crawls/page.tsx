import type { Metadata } from 'next';
import { Suspense } from 'react';

import { CrawlHistory } from '@/components/crawl-history';
import { PageHeading } from '@/components/page-heading';
import { SiteNavigation } from '@/components/site-navigation';
import { LoadingPanel } from '@/components/state-panel';

export const metadata: Metadata = { title: 'Сканирования' };
export default async function CrawlsPage({ params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = await params;
  return (
    <>
      <SiteNavigation siteId={siteId} />
      <PageHeading
        description="Запуски crawler и сравнения успешных полных обходов."
        eyebrow="Технический аудит"
        title="Сканирования"
      />
      <Suspense fallback={<LoadingPanel />}>
        <CrawlHistory siteId={siteId} />
      </Suspense>
    </>
  );
}
