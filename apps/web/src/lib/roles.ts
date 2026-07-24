import type { SiteStatus, WorkspaceRole } from '@smart-seo/contracts';

export function canWrite(role: WorkspaceRole | undefined): boolean {
  return role === 'OWNER' || role === 'ADMIN';
}

export const roleLabels: Record<WorkspaceRole, string> = {
  OWNER: 'Владелец',
  ADMIN: 'Администратор',
  MEMBER: 'Участник',
  VIEWER: 'Наблюдатель',
};

export const siteStatusLabels: Record<SiteStatus, string> = {
  ACTIVE: 'Активен',
  PAUSED: 'Приостановлен',
  ERROR: 'Ошибка',
};
