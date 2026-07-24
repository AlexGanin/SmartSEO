import { CrawlerError } from './errors.js';

export function isRetryableCrawlerError(error: unknown): boolean {
  if (error instanceof CrawlerError) {
    return error.retryable || error.httpStatus === 429 || (error.httpStatus ?? 0) >= 500;
  }
  return false;
}
