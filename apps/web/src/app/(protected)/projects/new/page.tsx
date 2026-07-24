import { Panel } from '@smart-seo/ui';
import type { Metadata } from 'next';
import { PageHeading } from '@/components/page-heading';
import { ProjectForm } from '@/components/project-form';

export const metadata: Metadata = { title: 'Новый проект' };
export default function NewProjectPage() {
  return (
    <>
      <PageHeading
        description="Сайт можно будет добавить сразу после создания проекта."
        eyebrow="Проекты"
        title="Новый проект"
      />
      <Panel className="p-5 sm:p-7">
        <ProjectForm />
      </Panel>
    </>
  );
}
