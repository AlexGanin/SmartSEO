import { CrawlerError } from '@smart-seo/crawler';

import { loadWorkerConfig } from '../src/config/worker-config.js';
import { CrawlerRuntimeService } from '../src/crawl/crawler-runtime.service.js';
import { testMock } from './test-mock.js';

function runtime(): CrawlerRuntimeService {
  return new CrawlerRuntimeService(
    loadWorkerConfig({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://test:test@127.0.0.1:55432/test',
      REDIS_URL: 'redis://127.0.0.1:6379/15',
    }),
  );
}

function response(status: number, body = '') {
  return {
    requestedUrl: 'https://sub.example.test/robots.txt',
    finalUrl: 'https://sub.example.test/robots.txt',
    status,
    headers: { 'content-type': 'text/plain' },
    body: Buffer.from(body),
    redirectChain: [],
    responseTimeMs: 1,
  };
}

describe('CrawlerRuntimeService robots policy', () => {
  it('reuses persisted robots text for the base origin without a network fetch', async () => {
    const service = runtime();
    const get = testMock(async () => response(200));
    service.metadata.get = get;

    const robots = await service.robotsFor(
      'https://example.test/private/a',
      'https://example.test/',
      'User-agent: SmartSEOBot\nDisallow: /private',
      'SmartSEOBot',
      1_234,
    );

    expect(robots.isAllowed('https://example.test/private/a', 'SmartSEOBot')).toBe(false);
    expect(get.calls).toHaveLength(0);
  });

  it('fetches robots for the actual allowed origin with the site timeout and caches it', async () => {
    const service = runtime();
    const get = testMock(async () => response(200, 'User-agent: SmartSEOBot\nDisallow: /private'));
    service.metadata.get = get;

    const first = await service.robotsFor(
      'https://sub.example.test/private/a',
      'https://example.test/',
      '',
      'SmartSEOBot',
      1_234,
    );
    const second = await service.robotsFor(
      'https://sub.example.test/public',
      'https://example.test/',
      '',
      'SmartSEOBot',
      1_234,
    );

    expect(first.isAllowed('https://sub.example.test/private/a', 'SmartSEOBot')).toBe(false);
    expect(second.isAllowed('https://sub.example.test/public', 'SmartSEOBot')).toBe(true);
    expect(get.calls).toHaveLength(1);
    expect(get.calls[0]).toEqual([
      'https://sub.example.test/robots.txt',
      {
        overallTimeoutMs: 1_234,
        allowedContentTypes: ['text/plain', 'text/html', 'application/octet-stream'],
        acceptMissingContentType: true,
        redirectScope: {
          baseHost: 'sub.example.test',
          allowedHosts: [],
          followSubdomains: false,
        },
        redirectPolicy: expect.any(Function),
        headers: {
          'user-agent': 'SmartSEOBot',
          accept: 'text/plain,*/*;q=0.1',
        },
      },
    ]);
  });

  it.each([
    [401, false],
    [403, false],
    [404, true],
  ] as const)('maps robots HTTP %s to the safe crawl policy', async (status, allowed) => {
    const service = runtime();
    service.metadata.get = testMock(async () => response(status));

    const robots = await service.robotsFor(
      'https://sub.example.test/a',
      'https://example.test/',
      '',
      'SmartSEOBot',
      2_000,
    );
    expect(robots.isAllowed('https://sub.example.test/a', 'SmartSEOBot')).toBe(allowed);
  });

  it('evicts a rejected cache entry so a later recovery can refetch robots', async () => {
    const service = runtime();
    let attempt = 0;
    const get = testMock(async () => {
      attempt += 1;
      if (attempt === 1) {
        throw new CrawlerError('DNS_FAILED', 'temporary DNS failure', true);
      }
      return response(200, 'User-agent: *\nAllow: /');
    });
    service.metadata.get = get;

    await expect(
      service.robotsFor(
        'https://sub.example.test/a',
        'https://example.test/',
        '',
        'SmartSEOBot',
        2_000,
      ),
    ).rejects.toMatchObject({ code: 'DNS_FAILED', retryable: true });
    await expect(
      service.robotsFor(
        'https://sub.example.test/a',
        'https://example.test/',
        '',
        'SmartSEOBot',
        2_000,
      ),
    ).resolves.toBeDefined();
    expect(get.calls).toHaveLength(2);
  });

  it('classifies robots 5xx as retryable instead of silently allowing crawl', async () => {
    const service = runtime();
    service.metadata.get = testMock(async () => response(503));

    await expect(
      service.robotsFor(
        'https://sub.example.test/a',
        'https://example.test/',
        '',
        'SmartSEOBot',
        2_000,
      ),
    ).rejects.toMatchObject({
      code: 'FETCH_FAILED',
      retryable: true,
      httpStatus: 503,
    });
  });
});
