import {
  comparisonState,
  diffSnapshots,
  mergeCoverageIssues,
  type ComparableSnapshot,
} from '../src/crawl/audit-diff.js';

function snapshot(overrides: Partial<ComparableSnapshot> = {}): ComparableSnapshot {
  return {
    httpStatus: 200,
    finalUrl: 'https://example.test/page',
    isIndexable: true,
    title: 'Before',
    description: 'Description',
    h1: ['Heading'],
    canonicalUrl: 'https://example.test/page',
    robotsAllowed: true,
    metaRobots: ['index'],
    xRobotsTag: [],
    contentHash: 'a'.repeat(64),
    seoHash: 'b'.repeat(64),
    fetchErrorCode: null,
    ...overrides,
  };
}

describe('audit snapshot diff', () => {
  it('classifies added and removal-safe missing pages', () => {
    expect(diffSnapshots(null, snapshot(), true).codes).toEqual(['ADDED']);
    expect(diffSnapshots(snapshot(), null, true).codes).toEqual(['REMOVED']);
  });

  it('suppresses removed when coverage is partial', () => {
    expect(diffSnapshots(snapshot(), null, false)).toEqual({ codes: [], changes: [] });
    expect(comparisonState(true, false)).toBe('PARTIAL');
  });

  it('does not synthesize changes from a fetch-error attempt', () => {
    const failed = snapshot({
      httpStatus: null,
      title: null,
      canonicalUrl: null,
      fetchErrorCode: 'FETCH_FAILED',
    });
    expect(diffSnapshots(snapshot(), failed, false)).toEqual({ codes: [], changes: [] });
  });

  it('emits typed field changes with old and new values', () => {
    const result = diffSnapshots(
      snapshot(),
      snapshot({
        httpStatus: 301,
        finalUrl: 'https://example.test/new',
        isIndexable: false,
        title: 'After',
        h1: ['New heading'],
        metaRobots: ['noindex'],
        contentHash: 'c'.repeat(64),
        seoHash: 'd'.repeat(64),
      }),
      true,
    );
    expect(result.codes).toEqual([
      'HTTP_STATUS_CHANGED',
      'REDIRECT_TARGET_CHANGED',
      'INDEXABILITY_CHANGED',
      'TITLE_CHANGED',
      'H1_CHANGED',
      'ROBOTS_CHANGED',
      'CONTENT_CHANGED',
      'SEO_CHANGED',
    ]);
    expect(result.changes).toContainEqual({
      code: 'HTTP_STATUS_CHANGED',
      before: 200,
      after: 301,
    });
  });

  it('includes robotsAllowed in the old and new robots values', () => {
    const result = diffSnapshots(snapshot(), snapshot({ robotsAllowed: false }), true);

    expect(result.changes).toContainEqual({
      code: 'ROBOTS_CHANGED',
      before: ['robotsAllowed=true', 'metaRobots=["index"]', 'xRobotsTag=[]'],
      after: ['robotsAllowed=false', 'metaRobots=["index"]', 'xRobotsTag=[]'],
    });
  });

  it('deduplicates durable coverage issues', () => {
    expect(
      mergeCoverageIssues(['FETCH_ERRORS', 'UNKNOWN'], ['FETCH_ERRORS', 'MAX_PAGES_REACHED']),
    ).toEqual(['FETCH_ERRORS', 'MAX_PAGES_REACHED']);
    expect(comparisonState(false, true)).toBe('NO_BASELINE');
  });
});
