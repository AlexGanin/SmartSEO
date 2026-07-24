import { gzipSync } from 'node:zlib';

import {
  analyzeHtml,
  crawlJobOptions,
  decodeSitemapBody,
  determineIndexability,
  finalizationJobId,
  isRetryableCrawlerError,
  orchestrationJobId,
  pageJobId,
  parseRobots,
  parseSitemap,
  validateCrawlSchedule,
  CrawlerError,
  type ScheduleValidationError,
} from '../src/index.js';

describe('robots and sitemap parsing', () => {
  it('applies user-agent rules and extracts unique sitemaps', () => {
    const robots = parseRobots(
      'https://example.com/robots.txt',
      'User-agent: SmartSEOBot\nDisallow: /private\nSitemap: https://example.com/a.xml\nSitemap: https://example.com/a.xml',
    );
    expect(robots.isAllowed('https://example.com/public', 'SmartSEOBot')).toBe(true);
    expect(robots.isAllowed('https://example.com/private/a', 'SmartSEOBot')).toBe(false);
    expect(robots.sitemaps).toEqual(['https://example.com/a.xml']);
  });

  it('parses urlsets, indexes and gzip payloads', () => {
    const urlset = '<urlset><url><loc>https://example.com/a</loc></url></urlset>';
    const index =
      '<sitemapindex><sitemap><loc>https://example.com/child.xml</loc></sitemap></sitemapindex>';
    expect(parseSitemap(urlset)).toEqual({
      type: 'urlset',
      urls: ['https://example.com/a'],
      truncated: false,
    });
    expect(parseSitemap(index)).toEqual({
      type: 'index',
      urls: ['https://example.com/child.xml'],
      truncated: false,
    });
    expect(decodeSitemapBody(gzipSync(urlset), { gzip: true }).toString()).toBe(urlset);
  });

  it('bounds extracted sitemap URL and child-sitemap collections', () => {
    const urlset = `<urlset>${Array.from(
      { length: 20 },
      (_, index) => `<url><loc>https://example.com/${index}</loc></url>`,
    ).join('')}</urlset>`;
    const index = `<sitemapindex>${Array.from(
      { length: 20 },
      (_, item) => `<sitemap><loc>https://example.com/${item}.xml</loc></sitemap>`,
    ).join('')}</sitemapindex>`;

    expect(parseSitemap(urlset, { maxUrls: 3 }).urls).toEqual([
      'https://example.com/0',
      'https://example.com/1',
      'https://example.com/2',
    ]);
    expect(parseSitemap(index, { maxSitemaps: 2 }).urls).toEqual([
      'https://example.com/0.xml',
      'https://example.com/1.xml',
    ]);
    expect(parseSitemap(urlset, { maxUrls: 3 }).truncated).toBe(true);
    expect(parseSitemap(index, { maxSitemaps: 2 }).truncated).toBe(true);
  });

  it('honors the configured user-agent while leaving other paths crawlable', () => {
    const robots = parseRobots(
      'https://example.com/robots.txt',
      [
        'User-agent: *',
        'Disallow: /global',
        'User-agent: SmartSEOBot',
        'Disallow: /private',
        'Allow: /private/public',
      ].join('\n'),
    );
    expect(robots.isAllowed('https://example.com/private/a', 'SmartSEOBot')).toBe(false);
    expect(robots.isAllowed('https://example.com/private/public', 'SmartSEOBot')).toBe(true);
    expect(robots.isAllowed('https://example.com/other', 'SmartSEOBot')).toBe(true);
  });

  it.each(['<not-a-sitemap/>', 'plain text'])(
    'rejects unsupported sitemap input without inventing URLs',
    (body) => {
      expect(() => parseSitemap(body)).toThrow();
    },
  );

  it('rejects a gzip expansion beyond the sitemap decompressed-size limit', () => {
    const compressed = gzipSync(`<urlset>${' '.repeat(2_000)}</urlset>`);
    expect(() => decodeSitemapBody(compressed, { gzip: true, maxDecompressedBytes: 100 })).toThrow(
      'Sitemap gzip payload is invalid or too large',
    );
  });
});

describe('HTML and indexability analysis', () => {
  it('bounds hostile metadata and link collections', () => {
    const analysis = analyzeHtml(
      `<html lang="${'x'.repeat(200)}"><head><title>${'t'.repeat(3000)}</title>
       <meta name="description" content="${'d'.repeat(6000)}">
       <meta name="robots" content="${Array.from({ length: 200 }, (_, i) => `rule${i}`).join(',')}">
       </head><body><h1>${'h'.repeat(3000)}</h1>
       ${Array.from({ length: 10 }, (_, i) => `<a href="/${i}">${'a'.repeat(3000)}</a>`).join('')}
       </body></html>`,
      {
        documentUrl: 'https://example.com/',
        scope: { baseHost: 'example.com', allowedHosts: [], followSubdomains: false },
        maxLinks: 3,
      },
    );
    expect(analysis.title).toHaveLength(2_000);
    expect(analysis.description).toHaveLength(5_000);
    expect(analysis.h1[0]).toHaveLength(2_000);
    expect(analysis.metaRobots).toHaveLength(100);
    expect(analysis.links).toHaveLength(3);
    expect(analysis.linksTruncated).toBe(true);
    expect(analysis.links[0]?.anchorText).toHaveLength(2_000);
  });

  it('returns the exact typed indexability reasons', () => {
    expect(
      determineIndexability({
        fetchedUrl: 'https://example.com/a',
        finalUrl: 'https://example.com/a',
        httpStatus: 404,
        contentType: 'text/plain',
        robotsAllowed: false,
        metaRobots: ['noindex'],
        xRobotsTag: ['noindex'],
        canonicalUrl: 'https://example.com/b',
      }),
    ).toEqual({
      isIndexable: false,
      reasons: [
        'HTTP_NOT_2XX',
        'UNSUPPORTED_CONTENT_TYPE',
        'ROBOTS_DISALLOWED',
        'META_NOINDEX',
        'X_ROBOTS_NOINDEX',
        'CANONICAL_TO_OTHER_URL',
      ],
    });
  });

  it('extracts normalized SEO fields, visible words and internal/external links', () => {
    const analysis = analyzeHtml(
      `<html lang="ru"><head>
        <title>  Example   title </title>
        <meta name="description" content=" Description ">
        <meta name="robots" content="INDEX, follow, index">
        <link rel="canonical" href="../canonical/?utm_source=ad">
        <style>hidden words</style><script>also hidden</script>
      </head><body>
        <h1> Primary heading </h1><h1>Second</h1>
        visible words here
        <a href="/inside?gclid=x" rel="nofollow sponsored"> Inside </a>
        <a href="https://outside.example/a">Outside</a>
        <a href="mailto:test@example.com">mail</a>
      </body></html>`,
      {
        documentUrl: 'https://example.com/catalog/page',
        ignoredQueryParams: ['utm_*', 'gclid'],
        scope: { baseHost: 'example.com', allowedHosts: [], followSubdomains: false },
      },
    );

    expect(analysis).toMatchObject({
      title: 'Example title',
      description: 'Description',
      h1: ['Primary heading', 'Second'],
      canonicalUrl: 'https://example.com/canonical/',
      metaRobots: ['index', 'follow'],
      language: 'ru',
      internalLinksCount: 1,
      externalLinksCount: 1,
    });
    expect(analysis.wordCount).toBeGreaterThanOrEqual(5);
    expect(analysis.links).toEqual([
      {
        url: 'https://example.com/inside',
        type: 'INTERNAL',
        rel: ['nofollow', 'sponsored'],
        anchorText: 'Inside',
      },
      {
        url: 'https://outside.example/a',
        type: 'EXTERNAL',
        rel: [],
        anchorText: 'Outside',
      },
    ]);
    expect(analysis.contentHash).toMatch(/^[a-f0-9]{64}$/u);
    expect(analysis.seoHash).toMatch(/^[a-f0-9]{64}$/u);
  });

  it('marks a fully eligible HTML response indexable', () => {
    expect(
      determineIndexability({
        fetchedUrl: 'https://example.com/a',
        finalUrl: 'https://example.com/a',
        httpStatus: 200,
        contentType: 'text/html; charset=utf-8',
        robotsAllowed: true,
        metaRobots: ['index', 'follow'],
        xRobotsTag: [],
        canonicalUrl: 'https://EXAMPLE.com:443/a#fragment',
      }),
    ).toEqual({ isIndexable: true, reasons: [] });
  });

  it('does not treat a redirected source URL as directly indexable', () => {
    expect(
      determineIndexability({
        fetchedUrl: 'https://example.com/source',
        finalUrl: 'https://example.com/final',
        httpStatus: 200,
        contentType: 'text/html',
        robotsAllowed: true,
        metaRobots: [],
        xRobotsTag: [],
        canonicalUrl: null,
      }),
    ).toEqual({ isIndexable: false, reasons: ['REDIRECTED'] });
  });
});

describe('crawl schedule validation', () => {
  it('calculates the next occurrence in the workspace timezone', () => {
    expect(
      validateCrawlSchedule('0 3 * * *', 'Europe/Moscow', new Date('2026-07-24T00:30:00Z')),
    ).toMatchObject({
      pattern: '0 3 * * *',
      timezone: 'Europe/Moscow',
      nextRunAt: new Date('2026-07-25T00:00:00.000Z'),
    });
  });

  it.each([
    ['*/30 * * * *', 'Europe/Moscow', 'SCHEDULE_INTERVAL_TOO_SHORT'],
    ['not a cron', 'Europe/Moscow', 'SCHEDULE_CRON_INVALID'],
    ['0 3 * * *', 'Invalid/Timezone', 'SCHEDULE_TIMEZONE_INVALID'],
  ] as const)('rejects unsafe schedule %s', (pattern, timezone, code) => {
    expect(() => validateCrawlSchedule(pattern, timezone)).toThrow(
      expect.objectContaining<Partial<ScheduleValidationError>>({ code }),
    );
  });
});

describe('queue idempotency and retry classification', () => {
  it('uses stable IDs and jittered exponential backoff', () => {
    expect(orchestrationJobId('run')).toBe('crawl-orchestration-run');
    expect(pageJobId('frontier')).toBe('crawl-page-frontier');
    expect(finalizationJobId('run')).toBe('crawl-finalization-run');
    expect(crawlJobOptions('id')).toMatchObject({
      jobId: 'id',
      attempts: 4,
      backoff: { type: 'exponential', delay: 1_000, jitter: 0.5 },
      removeOnComplete: true,
    });
  });

  it('retries only typed transient failures', () => {
    expect(isRetryableCrawlerError(new CrawlerError('DNS_FAILED', 'dns', true))).toBe(true);
    expect(isRetryableCrawlerError(new CrawlerError('FETCH_FAILED', '429', false, 429))).toBe(true);
    expect(isRetryableCrawlerError(new CrawlerError('FETCH_FAILED', '404', false, 404))).toBe(
      false,
    );
    expect(isRetryableCrawlerError(new Error('unknown'))).toBe(false);
  });
});
