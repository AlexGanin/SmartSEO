import type { Metadata } from 'next';
import { SiteSettings } from '@/components/site-settings';

export const metadata: Metadata = { title: 'Настройки сайта' };
export default async function SiteSettingsPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const { siteId } = await params;
  return <SiteSettings siteId={siteId} />;
}
