import type { Metadata } from 'next';
import { SiteOverview } from '@/components/site-overview';

export const metadata: Metadata = { title: 'Сайт' };
export default async function SiteOverviewPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const { siteId } = await params;
  return <SiteOverview siteId={siteId} />;
}
