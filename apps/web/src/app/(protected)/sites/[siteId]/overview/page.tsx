import type { Metadata } from 'next';
import { SiteAuditDashboard } from '@/components/site-audit-dashboard';
import { SiteNavigation } from '@/components/site-navigation';

export const metadata: Metadata = { title: 'Сайт' };
export default async function SiteOverviewPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const { siteId } = await params;
  return (
    <>
      <SiteNavigation siteId={siteId} />
      <SiteAuditDashboard siteId={siteId} />
    </>
  );
}
