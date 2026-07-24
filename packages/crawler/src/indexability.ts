import { normalizeUrl } from './url.js';

export type IndexabilityReason =
  | 'HTTP_NOT_2XX'
  | 'ROBOTS_DISALLOWED'
  | 'META_NOINDEX'
  | 'X_ROBOTS_NOINDEX'
  | 'REDIRECTED'
  | 'CANONICAL_TO_OTHER_URL'
  | 'UNSUPPORTED_CONTENT_TYPE'
  | 'FETCH_FAILED';

export interface IndexabilityInput {
  fetchedUrl: string;
  finalUrl: string;
  httpStatus: number | null;
  contentType: string | null;
  robotsAllowed: boolean | null;
  metaRobots: readonly string[];
  xRobotsTag: readonly string[];
  canonicalUrl: string | null;
  fetchFailed?: boolean;
}

export function determineIndexability(input: IndexabilityInput): {
  isIndexable: boolean;
  reasons: readonly IndexabilityReason[];
} {
  const reasons: IndexabilityReason[] = [];
  if (input.fetchFailed === true || input.httpStatus === null) {
    reasons.push('FETCH_FAILED');
  }
  if (input.httpStatus === null || input.httpStatus < 200 || input.httpStatus >= 300) {
    reasons.push('HTTP_NOT_2XX');
  }
  const mediaType = input.contentType?.split(';', 1)[0]?.trim().toLowerCase();
  if (mediaType !== 'text/html' && mediaType !== 'application/xhtml+xml') {
    reasons.push('UNSUPPORTED_CONTENT_TYPE');
  }
  if (input.robotsAllowed === false) {
    reasons.push('ROBOTS_DISALLOWED');
  }
  if (input.metaRobots.some((directive) => directive.toLowerCase() === 'noindex')) {
    reasons.push('META_NOINDEX');
  }
  if (input.xRobotsTag.some((directive) => directive.toLowerCase() === 'noindex')) {
    reasons.push('X_ROBOTS_NOINDEX');
  }
  if (normalizeUrl(input.fetchedUrl) !== normalizeUrl(input.finalUrl)) {
    reasons.push('REDIRECTED');
  }
  if (
    input.canonicalUrl !== null &&
    normalizeUrl(input.canonicalUrl) !== normalizeUrl(input.finalUrl)
  ) {
    reasons.push('CANONICAL_TO_OTHER_URL');
  }
  return { isIndexable: reasons.length === 0, reasons: [...new Set(reasons)] };
}
