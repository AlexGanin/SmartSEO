import type { Metadata } from 'next';

import { PageAuditDetail } from '@/components/page-audit-detail';
import { SiteNavigation } from '@/components/site-navigation';

export const metadata: Metadata = { title: 'Карточка страницы' };

export default async function PageDetailPage({
  params,
}: {
  params: Promise<{ siteId: string; pageId: string }>;
}) {
  const { siteId, pageId } = await params;
  return (
    <>
      <SiteNavigation siteId={siteId} />
      <PageAuditDetail pageId={pageId} siteId={siteId} />
    </>
  );
}
