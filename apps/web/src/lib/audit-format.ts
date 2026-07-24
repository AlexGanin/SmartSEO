import type {
  CrawlDiscoverySource,
  CrawlRunChangeCode,
  CrawlRunStatus,
  CrawlRunTrigger,
  IndexabilityReason,
  ScheduleStatus,
} from '@smart-seo/contracts';

export const runStatusLabels: Record<CrawlRunStatus, string> = {
  QUEUED: 'В очереди',
  RUNNING: 'Выполняется',
  CANCELLING: 'Отменяется',
  CANCELLED: 'Отменён',
  COMPLETED: 'Завершён',
  FAILED: 'Ошибка',
};

export const triggerLabels: Record<CrawlRunTrigger, string> = {
  MANUAL: 'Вручную',
  SCHEDULED: 'По расписанию',
  API: 'Через API',
};

export const sourceLabels: Record<CrawlDiscoverySource, string> = {
  ROOT: 'Главная',
  SITEMAP: 'Sitemap',
  LINK: 'Ссылка',
  REDIRECT: 'Редирект',
  MANUAL: 'Вручную',
};

export const reasonLabels: Record<IndexabilityReason, string> = {
  HTTP_NOT_2XX: 'HTTP-статус не 2xx',
  ROBOTS_DISALLOWED: 'Запрещено robots.txt',
  META_NOINDEX: 'meta robots: noindex',
  X_ROBOTS_NOINDEX: 'X-Robots-Tag: noindex',
  REDIRECTED: 'Страница перенаправляет',
  CANONICAL_TO_OTHER_URL: 'Canonical указывает на другой URL',
  UNSUPPORTED_CONTENT_TYPE: 'Неподдерживаемый тип содержимого',
  FETCH_FAILED: 'Ошибка загрузки',
};

export const changeLabels: Record<CrawlRunChangeCode, string> = {
  ADDED: 'Новая страница',
  REMOVED: 'Страница исчезла',
  HTTP_STATUS_CHANGED: 'Изменился HTTP-статус',
  REDIRECT_TARGET_CHANGED: 'Изменилась цель редиректа',
  INDEXABILITY_CHANGED: 'Изменилась техническая индексируемость',
  TITLE_CHANGED: 'Изменился title',
  DESCRIPTION_CHANGED: 'Изменилось description',
  H1_CHANGED: 'Изменился H1',
  CANONICAL_CHANGED: 'Изменился canonical',
  ROBOTS_CHANGED: 'Изменились robots directives',
  CONTENT_CHANGED: 'Значительно изменился контент',
  SEO_CHANGED: 'Изменились SEO-поля',
};

export const scheduleLabels: Record<ScheduleStatus, string> = {
  DISABLED: 'Отключено',
  PENDING: 'Ожидает регистрации',
  ACTIVE: 'Активно',
  ERROR: 'Ошибка регистрации',
};

export function formatDate(value: string | null, timezone = 'Europe/Moscow'): string {
  if (!value) return '—';
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      dateStyle: 'medium',
      timeStyle: 'medium',
      timeZone: timezone,
    }).format(new Date(value));
  } catch {
    return new Intl.DateTimeFormat('ru-RU', {
      dateStyle: 'medium',
      timeStyle: 'medium',
      timeZone: 'Europe/Moscow',
    }).format(new Date(value));
  }
}

export function formatDuration(value: number | null): string {
  if (value === null) return '—';
  if (value < 1_000) return `${value} мс`;
  const seconds = Math.round(value / 1_000);
  if (seconds < 60) return `${seconds} с`;
  return `${Math.floor(seconds / 60)} мин ${seconds % 60} с`;
}

export function statusTone(status: CrawlRunStatus): 'neutral' | 'progress' | 'warning' | 'danger' {
  if (status === 'FAILED') return 'danger';
  if (status === 'CANCELLED' || status === 'CANCELLING') return 'warning';
  if (status === 'RUNNING' || status === 'COMPLETED') return 'progress';
  return 'neutral';
}
