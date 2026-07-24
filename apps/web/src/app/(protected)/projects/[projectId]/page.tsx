import type { Metadata } from 'next';
import { ProjectDetails } from '@/components/project-details';

export const metadata: Metadata = { title: 'Проект' };

export default async function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <ProjectDetails projectId={projectId} />;
}
