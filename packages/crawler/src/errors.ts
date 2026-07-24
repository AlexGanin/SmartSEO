export type CrawlerErrorCode =
  | 'ABORTED'
  | 'BODY_TOO_LARGE'
  | 'CONNECT_TIMEOUT'
  | 'DNS_FAILED'
  | 'FETCH_FAILED'
  | 'HEADER_TOO_LARGE'
  | 'INVALID_CONTENT_ENCODING'
  | 'INVALID_REDIRECT'
  | 'INVALID_URL'
  | 'PRIVATE_TARGET_FORBIDDEN'
  | 'READ_TIMEOUT'
  | 'REDIRECT_FORBIDDEN'
  | 'REDIRECT_LIMIT_EXCEEDED'
  | 'RESPONSE_TIMEOUT'
  | 'ROBOTS_DISALLOWED'
  | 'UNSUPPORTED_CONTENT_TYPE'
  | 'UNSUPPORTED_PORT'
  | 'UNSUPPORTED_PROTOCOL';

export class CrawlerError extends Error {
  constructor(
    readonly code: CrawlerErrorCode,
    message: string,
    readonly retryable = false,
    readonly httpStatus: number | null = null,
  ) {
    super(message);
    this.name = 'CrawlerError';
  }
}

export function safeCrawlerErrorMessage(error: unknown): string {
  if (error instanceof CrawlerError) {
    return error.message.slice(0, 1_000);
  }
  return 'Crawler request failed';
}
