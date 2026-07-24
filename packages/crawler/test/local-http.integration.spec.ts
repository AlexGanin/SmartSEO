import { createServer, type Server } from 'node:http';
import { gzipSync } from 'node:zlib';

import {
  SafeHttpClient,
  SsrfGuard,
  analyzeHtml,
  decodeSitemapBody,
  parseRobots,
  parseSitemap,
  type DnsResolver,
} from '../src/index.js';

const fixtureResolver: DnsResolver = {
  async resolve(hostname) {
    if (hostname !== 'fixture.test') {
      throw new Error(`Unexpected fixture hostname: ${hostname}`);
    }
    return [{ address: '127.0.0.1', family: 4 }];
  },
};

describe('controlled local HTTP crawler transport', () => {
  let server: Server;
  let observedHost = '';

  beforeAll(async () => {
    server = createServer((request, response) => {
      observedHost = request.headers.host ?? '';
      const url = new URL(request.url ?? '/', 'http://fixture.test');
      if (url.pathname === '/robots.txt') {
        response.setHeader('content-type', 'text/plain');
        response.end(
          'User-agent: SmartSEOBot\nDisallow: /blocked\nSitemap: http://fixture.test/sitemap.xml.gz',
        );
        return;
      }
      if (url.pathname === '/sitemap.xml.gz') {
        response.setHeader('content-type', 'application/gzip');
        response.end(gzipSync('<urlset><url><loc>http://fixture.test/ok</loc></url></urlset>'));
        return;
      }
      if (url.pathname === '/redirect') {
        response.statusCode = 302;
        response.setHeader('location', '/ok');
        response.end();
        return;
      }
      if (url.pathname === '/slow') {
        setTimeout(() => {
          response.setHeader('content-type', 'text/html');
          response.end('<html>late</html>');
        }, 100);
        return;
      }
      if (url.pathname === '/oversized') {
        response.setHeader('content-type', 'text/html');
        response.end('x'.repeat(2_000));
        return;
      }
      if (url.pathname === '/large-header') {
        response.setHeader('content-type', 'text/html');
        response.setHeader('x-fixture-large', 'x'.repeat(2_000));
        response.end('<html>header</html>');
        return;
      }
      if (url.pathname === '/binary') {
        response.setHeader('content-type', 'application/octet-stream');
        response.end(Buffer.from([0, 1, 2, 3]));
        return;
      }
      if (url.pathname === '/error') {
        response.statusCode = 500;
        response.setHeader('content-type', 'text/html');
        response.end('<html>failed page</html>');
        return;
      }
      response.setHeader('content-type', 'text/html; charset=utf-8');
      response.setHeader('x-robots-tag', 'index, follow');
      response.end(
        '<html lang="ru"><head><title>Fixture</title></head><body><h1>Root</h1><a href="/child">Child</a></body></html>',
      );
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(80, '127.0.0.1', resolve);
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  function client(limits: ConstructorParameters<typeof SafeHttpClient>[2] = {}) {
    return new SafeHttpClient(
      new SsrfGuard({
        resolver: fixtureResolver,
        environment: 'test',
        allowPrivateTargets: true,
      }),
      undefined,
      limits,
    );
  }

  it('pins loopback only in explicit test mode and preserves the logical Host header', async () => {
    const response = await client().get('http://fixture.test/ok', {
      allowedContentTypes: ['text/html'],
      headers: { 'user-agent': 'SmartSEOBot' },
    });
    expect(response.status).toBe(200);
    expect(observedHost).toBe('fixture.test');
    expect(response.finalUrl).toBe('http://fixture.test/ok');
  });

  it('loads root, robots and gzip sitemap through the same guarded transport', async () => {
    const http = client();
    const [root, robotsResponse, sitemapResponse] = await Promise.all([
      http.get('http://fixture.test/', { allowedContentTypes: ['text/html'] }),
      http.get('http://fixture.test/robots.txt', {
        allowedContentTypes: ['text/plain'],
      }),
      http.get('http://fixture.test/sitemap.xml.gz', {
        allowedContentTypes: ['application/gzip'],
      }),
    ]);

    const robots = parseRobots(robotsResponse.finalUrl, robotsResponse.body.toString('utf8'));
    const sitemap = parseSitemap(
      decodeSitemapBody(sitemapResponse.body, { gzip: true }).toString('utf8'),
    );
    const analysis = analyzeHtml(root.body, {
      documentUrl: root.finalUrl,
      scope: {
        baseHost: 'fixture.test',
        allowedHosts: [],
        followSubdomains: false,
      },
    });

    expect(robots.isAllowed('http://fixture.test/blocked/a', 'SmartSEOBot')).toBe(false);
    expect(robots.sitemaps).toEqual(['http://fixture.test/sitemap.xml.gz']);
    expect(sitemap).toEqual({
      type: 'urlset',
      urls: ['http://fixture.test/ok'],
      truncated: false,
    });
    expect(analysis).toMatchObject({
      title: 'Fixture',
      h1: ['Root'],
      internalLinksCount: 1,
    });
  });

  it('follows a relative redirect and records the hop', async () => {
    await expect(
      client().get('http://fixture.test/redirect', {
        allowedContentTypes: ['text/html'],
      }),
    ).resolves.toMatchObject({
      finalUrl: 'http://fixture.test/ok',
      redirectChain: [{ status: 302, url: 'http://fixture.test/ok' }],
    });
  });

  it('enforces per-request timeout, body size and executable content rejection', async () => {
    const http = client({
      overallTimeoutMs: 1_000,
      maxBodyBytes: 100,
    });
    await expect(
      http.get('http://fixture.test/slow', {
        allowedContentTypes: ['text/html'],
        overallTimeoutMs: 20,
      }),
    ).rejects.toMatchObject({ code: 'RESPONSE_TIMEOUT' });
    await expect(
      http.get('http://fixture.test/oversized', {
        allowedContentTypes: ['text/html'],
      }),
    ).rejects.toMatchObject({ code: 'BODY_TOO_LARGE' });
    await expect(
      http.get('http://fixture.test/binary', {
        allowedContentTypes: ['text/html'],
      }),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_CONTENT_TYPE' });
  });

  it('classifies a transport header overflow with the typed header-limit code', async () => {
    await expect(
      client({ maxHeaderBytes: 256 }).get('http://fixture.test/large-header', {
        allowedContentTypes: ['text/html'],
      }),
    ).rejects.toMatchObject({ code: 'HEADER_TOO_LARGE' });
  });

  it('keeps a successful page usable when another page returns an error response', async () => {
    const results = await Promise.allSettled([
      client().get('http://fixture.test/error', {
        allowedContentTypes: ['text/html'],
      }),
      client().get('http://fixture.test/ok', {
        allowedContentTypes: ['text/html'],
      }),
    ]);
    expect(results[0]).toMatchObject({
      status: 'fulfilled',
      value: { status: 500 },
    });
    expect(results[1]).toMatchObject({
      status: 'fulfilled',
      value: { status: 200 },
    });
  });
});
