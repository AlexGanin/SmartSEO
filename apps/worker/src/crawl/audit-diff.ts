import type {
  CrawlComparisonState,
  CrawlCoverageIssue,
  CrawlRunChangeCode,
  CrawlRunChangeValue,
} from '@smart-seo/contracts';

export interface ComparableSnapshot {
  httpStatus: number | null;
  finalUrl: string;
  isIndexable: boolean;
  title: string | null;
  description: string | null;
  h1: readonly string[];
  canonicalUrl: string | null;
  robotsAllowed: boolean | null;
  metaRobots: readonly string[];
  xRobotsTag: readonly string[];
  contentHash: string | null;
  seoHash: string | null;
  fetchErrorCode: string | null;
}

export interface SnapshotDiff {
  codes: CrawlRunChangeCode[];
  changes: CrawlRunChangeValue[];
}

function append(
  result: SnapshotDiff,
  code: CrawlRunChangeCode,
  before: CrawlRunChangeValue['before'],
  after: CrawlRunChangeValue['after'],
): void {
  result.codes.push(code);
  result.changes.push({ code, before, after });
}

function arraysEqual(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function robotsValue(snapshot: ComparableSnapshot): string[] {
  return [
    `robotsAllowed=${snapshot.robotsAllowed === null ? 'unknown' : String(snapshot.robotsAllowed)}`,
    `metaRobots=${JSON.stringify(snapshot.metaRobots)}`,
    `xRobotsTag=${JSON.stringify(snapshot.xRobotsTag)}`,
  ];
}

export function diffSnapshots(
  before: ComparableSnapshot | null,
  after: ComparableSnapshot | null,
  allowRemoval: boolean,
): SnapshotDiff {
  const result: SnapshotDiff = { codes: [], changes: [] };
  if (before === null && after !== null) {
    append(result, 'ADDED', null, after.finalUrl);
    return result;
  }
  if (before !== null && after === null) {
    if (allowRemoval) {
      append(result, 'REMOVED', before.finalUrl, null);
    }
    return result;
  }
  if (before === null || after === null || after.fetchErrorCode !== null) {
    return result;
  }
  if (before.httpStatus !== after.httpStatus) {
    append(result, 'HTTP_STATUS_CHANGED', before.httpStatus, after.httpStatus);
  }
  if (before.finalUrl !== after.finalUrl) {
    append(result, 'REDIRECT_TARGET_CHANGED', before.finalUrl, after.finalUrl);
  }
  if (before.isIndexable !== after.isIndexable) {
    append(result, 'INDEXABILITY_CHANGED', before.isIndexable, after.isIndexable);
  }
  if (before.title !== after.title) {
    append(result, 'TITLE_CHANGED', before.title, after.title);
  }
  if (before.description !== after.description) {
    append(result, 'DESCRIPTION_CHANGED', before.description, after.description);
  }
  if (!arraysEqual(before.h1, after.h1)) {
    append(result, 'H1_CHANGED', [...before.h1], [...after.h1]);
  }
  if (before.canonicalUrl !== after.canonicalUrl) {
    append(result, 'CANONICAL_CHANGED', before.canonicalUrl, after.canonicalUrl);
  }
  if (
    before.robotsAllowed !== after.robotsAllowed ||
    !arraysEqual(before.metaRobots, after.metaRobots) ||
    !arraysEqual(before.xRobotsTag, after.xRobotsTag)
  ) {
    append(result, 'ROBOTS_CHANGED', robotsValue(before), robotsValue(after));
  }
  if (before.contentHash !== after.contentHash) {
    append(result, 'CONTENT_CHANGED', before.contentHash, after.contentHash);
  }
  if (before.seoHash !== after.seoHash) {
    append(result, 'SEO_CHANGED', before.seoHash, after.seoHash);
  }
  return result;
}

export function mergeCoverageIssues(
  stored: unknown,
  additional: readonly CrawlCoverageIssue[],
): CrawlCoverageIssue[] {
  const allowed = new Set<CrawlCoverageIssue>([
    'MAX_PAGES_REACHED',
    'SITEMAP_INCOMPLETE',
    'LINK_EXTRACTION_TRUNCATED',
    'DEPTH_LIMIT_REACHED',
    'FETCH_ERRORS',
  ]);
  const current = Array.isArray(stored)
    ? stored.filter(
        (value): value is CrawlCoverageIssue =>
          typeof value === 'string' && allowed.has(value as CrawlCoverageIssue),
      )
    : [];
  return [...new Set([...current, ...additional])];
}

export function comparisonState(hasBaseline: boolean, removalSafe: boolean): CrawlComparisonState {
  if (!hasBaseline) {
    return 'NO_BASELINE';
  }
  return removalSafe ? 'COMPLETE' : 'PARTIAL';
}
