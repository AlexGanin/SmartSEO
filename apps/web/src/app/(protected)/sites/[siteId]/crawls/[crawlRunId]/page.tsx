import type { Metadata } from 'next';

import { CrawlRunDetail } from '@/components/crawl-run-detail';
import { SiteNavigation } from '@/components/site-navigation';

export const metadata: Metadata = { title: 'Сканирование' };
export default async function CrawlPage({
  params,
}: {
  params: Promise<{ siteId: string; crawlRunId: string }>;
}) {
  const { siteId, crawlRunId } = await params;
  return (
    <>
      <SiteNavigation siteId={siteId} />
      <CrawlRunDetail crawlRunId={crawlRunId} siteId={siteId} />
    </>
  );
}
