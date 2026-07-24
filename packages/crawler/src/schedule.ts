import { CronExpressionParser } from 'cron-parser';

export const MIN_CRAWL_SCHEDULE_INTERVAL_MS = 60 * 60 * 1_000;

export type ScheduleValidationErrorCode =
  'SCHEDULE_CRON_INVALID' | 'SCHEDULE_INTERVAL_TOO_SHORT' | 'SCHEDULE_TIMEZONE_INVALID';

export class ScheduleValidationError extends Error {
  constructor(
    readonly code: ScheduleValidationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ScheduleValidationError';
  }
}

export interface CrawlScheduleValidation {
  pattern: string;
  timezone: string;
  nextRunAt: Date;
}

function validateTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format();
  } catch {
    throw new ScheduleValidationError(
      'SCHEDULE_TIMEZONE_INVALID',
      'Schedule timezone must be a valid IANA timezone',
    );
  }
}

export function validateCrawlSchedule(
  pattern: string,
  timezone: string,
  currentDate = new Date(),
): CrawlScheduleValidation {
  const normalizedPattern = pattern.trim().replace(/\s+/gu, ' ');
  if (normalizedPattern.split(' ').length !== 5) {
    throw new ScheduleValidationError(
      'SCHEDULE_CRON_INVALID',
      'Crawl schedule must use the standard five-field cron format',
    );
  }
  validateTimezone(timezone);

  try {
    const expression = CronExpressionParser.parse(normalizedPattern, {
      currentDate,
      tz: timezone,
    });
    const occurrences = Array.from({ length: 4 }, () => expression.next().toDate());
    for (let index = 1; index < occurrences.length; index += 1) {
      const previous = occurrences[index - 1];
      const current = occurrences[index];
      if (
        previous !== undefined &&
        current !== undefined &&
        current.getTime() - previous.getTime() < MIN_CRAWL_SCHEDULE_INTERVAL_MS
      ) {
        throw new ScheduleValidationError(
          'SCHEDULE_INTERVAL_TOO_SHORT',
          'Crawl schedule interval must be at least one hour',
        );
      }
    }
    const nextRunAt = occurrences[0];
    if (nextRunAt === undefined) {
      throw new ScheduleValidationError(
        'SCHEDULE_CRON_INVALID',
        'Crawl schedule has no next occurrence',
      );
    }
    return { pattern: normalizedPattern, timezone, nextRunAt };
  } catch (error) {
    if (error instanceof ScheduleValidationError) {
      throw error;
    }
    throw new ScheduleValidationError('SCHEDULE_CRON_INVALID', 'Crawl schedule is invalid');
  }
}
