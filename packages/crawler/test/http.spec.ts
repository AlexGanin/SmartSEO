import { gzipSync } from 'node:zlib';

import {
  CrawlerError,
  SafeHttpClient,
  SsrfGuard,
  type DnsResolver,
  type PinnedRequestInput,
  type PinnedTransport,
  type PinnedTransportResponse,
} from '../src/index.js';

class FakeTransport implements PinnedTransport {
  readonly calls: PinnedRequestInput[] = [];
  closeCalls = 0;

  constructor(
    private readonly responses: {
      status: number;
      headers?: Record<string, string>;
      body?: string | Buffer;
      delayMs?: number;
    }[],
  ) {}

  async request(input: PinnedRequestInput): Promise<PinnedTransportResponse> {
    this.calls.push(input);
    const response = this.responses.shift();
    if (response === undefined) {
      throw new Error('No fake response');
    }
    if (response.delayMs !== undefined) {
      await new Promise<void>((resolve) => setTimeout(resolve, response.delayMs));
    }
    return {
      status: response.status,
      headers: response.headers ?? { 'content-type': 'text/html' },
      body: {
        async *[Symbol.asyncIterator]() {
          yield Buffer.isBuffer(response.body) ? response.body : Buffer.from(response.body ?? '');
        },
      },
      close: () => {
        this.closeCalls += 1;
        return Promise.resolve();
      },
    };
  }
}

const resolver: DnsResolver = {
  async resolve(hostname) {
    return [
      {
        address: hostname === 'redirect.example' ? '1.1.1.1' : '8.8.8.8',
        family: 4,
      },
    ];
  },
};

describe('SafeHttpClient', () => {
  it('revalidates and pins every redirect target and stores target hops', async () => {
    const transport = new FakeTransport([
      {
        status: 302,
        headers: { location: 'https://redirect.example/final' },
      },
      { status: 200, body: '<html>ok</html>' },
    ]);
    const response = await new SafeHttpClient(new SsrfGuard({ resolver }), transport).get(
      'https://start.example/',
      { allowedContentTypes: ['text/html'] },
    );
    expect(transport.calls.map((call) => call.target.pinnedAddress.address)).toEqual([
      '8.8.8.8',
      '1.1.1.1',
    ]);
    expect(response.redirectChain).toEqual([
      { status: 302, url: 'https://redirect.example/final' },
    ]);
  });

  it('rejects an out-of-scope redirect before making a request to its target', async () => {
    const transport = new FakeTransport([
      {
        status: 302,
        headers: { location: 'https://redirect.example/final' },
      },
    ]);
    await expect(
      new SafeHttpClient(new SsrfGuard({ resolver }), transport).get('https://start.example/', {
        redirectScope: {
          baseHost: 'start.example',
          allowedHosts: [],
          followSubdomains: false,
        },
      }),
    ).rejects.toMatchObject({ code: 'REDIRECT_FORBIDDEN' });
    expect(transport.calls).toHaveLength(1);
  });

  it('applies an async redirect policy before following a same-origin hop', async () => {
    const transport = new FakeTransport([{ status: 302, headers: { location: '/private' } }]);
    const policyTargets: URL[] = [];
    const policy = async (target: URL): Promise<boolean> => {
      policyTargets.push(target);
      return !target.pathname.startsWith('/private');
    };
    await expect(
      new SafeHttpClient(new SsrfGuard({ resolver }), transport).get('https://start.example/', {
        redirectPolicy: policy,
      }),
    ).rejects.toMatchObject({ code: 'REDIRECT_FORBIDDEN' });
    expect(policyTargets).toEqual([new URL('https://start.example/private')]);
    expect(transport.calls).toHaveLength(1);
  });

  it('bounds the whole redirect chain by one overall deadline', async () => {
    const transport = new FakeTransport([
      {
        status: 302,
        headers: { location: 'https://redirect.example/final' },
        delayMs: 20,
      },
      { status: 200, body: 'ok', delayMs: 20 },
    ]);
    await expect(
      new SafeHttpClient(new SsrfGuard({ resolver }), transport, {
        overallTimeoutMs: 30,
      }).get('https://start.example/', { allowedContentTypes: ['text/html'] }),
    ).rejects.toMatchObject({ code: 'RESPONSE_TIMEOUT', retryable: true });
  });

  it('applies the overall deadline while DNS validation is still pending', async () => {
    const hangingResolver: DnsResolver = {
      async resolve() {
        return new Promise<never>(() => undefined);
      },
    };
    const transport = new FakeTransport([{ status: 200, body: 'unreachable' }]);
    await expect(
      new SafeHttpClient(new SsrfGuard({ resolver: hangingResolver }), transport, {
        overallTimeoutMs: 20,
      }).get('https://dns-timeout.example/'),
    ).rejects.toMatchObject({ code: 'RESPONSE_TIMEOUT', retryable: true });
    expect(transport.calls).toHaveLength(0);
  });

  it('rejects an oversized streamed body', async () => {
    const transport = new FakeTransport([{ status: 200, body: '123456' }]);
    await expect(
      new SafeHttpClient(new SsrfGuard({ resolver }), transport, {
        maxBodyBytes: 5,
      }).get('https://start.example/', { allowedContentTypes: ['text/html'] }),
    ).rejects.toMatchObject({ code: 'BODY_TOO_LARGE' });
  });

  it('applies a smaller per-request overall timeout without extending the client cap', async () => {
    const transport = new FakeTransport([{ status: 200, body: 'ok', delayMs: 20 }]);
    await expect(
      new SafeHttpClient(new SsrfGuard({ resolver }), transport, {
        overallTimeoutMs: 100,
      }).get('https://start.example/', {
        allowedContentTypes: ['text/html'],
        overallTimeoutMs: 5,
      }),
    ).rejects.toMatchObject({ code: 'RESPONSE_TIMEOUT', retryable: true });
    expect(transport.closeCalls).toBe(1);
  });

  it('rejects gzip expansion beyond the decompressed body limit', async () => {
    const transport = new FakeTransport([
      {
        status: 200,
        headers: {
          'content-type': 'text/html',
          'content-encoding': 'gzip',
        },
        body: gzipSync('a'.repeat(10_000)),
      },
    ]);
    await expect(
      new SafeHttpClient(new SsrfGuard({ resolver }), transport, {
        maxBodyBytes: 1_000,
        maxDecompressedBytes: 100,
      }).get('https://start.example/', { allowedContentTypes: ['text/html'] }),
    ).rejects.toMatchObject({ code: 'BODY_TOO_LARGE' });
    expect(transport.closeCalls).toBe(1);
  });

  it('decodes a supported compressed response after enforcing compressed-size limits', async () => {
    const body = '<html>compressed response</html>';
    const transport = new FakeTransport([
      {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'content-encoding': 'gzip',
        },
        body: gzipSync(body),
      },
    ]);
    await expect(
      new SafeHttpClient(new SsrfGuard({ resolver }), transport).get('https://start.example/', {
        allowedContentTypes: ['text/html'],
      }),
    ).resolves.toMatchObject({ body: Buffer.from(body), status: 200 });
  });

  it('rejects unsupported content encodings and content types', async () => {
    const encoded = new FakeTransport([
      {
        status: 200,
        headers: {
          'content-type': 'text/html',
          'content-encoding': 'compress',
        },
        body: 'encoded',
      },
    ]);
    await expect(
      new SafeHttpClient(new SsrfGuard({ resolver }), encoded).get('https://start.example/', {
        allowedContentTypes: ['text/html'],
      }),
    ).rejects.toMatchObject({ code: 'INVALID_CONTENT_ENCODING' });

    const executable = new FakeTransport([
      {
        status: 200,
        headers: { 'content-type': 'application/x-msdownload' },
        body: 'MZ',
      },
    ]);
    await expect(
      new SafeHttpClient(new SsrfGuard({ resolver }), executable).get(
        'https://start.example/file.exe',
        { allowedContentTypes: ['text/html'] },
      ),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_CONTENT_TYPE' });
  });

  it('does not forward caller-provided Cookie or Authorization headers', async () => {
    const transport = new FakeTransport([{ status: 200, body: 'ok' }]);
    await new SafeHttpClient(new SsrfGuard({ resolver }), transport).get('https://start.example/', {
      allowedContentTypes: ['text/html'],
      headers: {
        Authorization: 'Bearer secret',
        Cookie: 'session=secret',
        'User-Agent': 'SmartSEOBot',
      },
    });
    expect(transport.calls[0]?.headers).toEqual({
      'user-agent': 'SmartSEOBot',
      'accept-encoding': 'gzip, deflate, br',
    });
  });

  it('rejects redirect loops at the configured hop limit', async () => {
    const transport = new FakeTransport([
      { status: 302, headers: { location: '/b' } },
      { status: 302, headers: { location: '/a' } },
      { status: 302, headers: { location: '/b' } },
    ]);
    await expect(
      new SafeHttpClient(new SsrfGuard({ resolver }), transport, {
        maxRedirects: 2,
      }).get('https://start.example/a'),
    ).rejects.toMatchObject({ code: 'REDIRECT_LIMIT_EXCEEDED' });
    expect(transport.closeCalls).toBe(3);
  });

  it('fails closed when a same-host redirect re-resolves to loopback', async () => {
    let resolutions = 0;
    const rebindingResolver: DnsResolver = {
      async resolve() {
        resolutions += 1;
        return resolutions === 1
          ? [{ address: '8.8.8.8', family: 4 }]
          : [{ address: '127.0.0.1', family: 4 }];
      },
    };
    const transport = new FakeTransport([{ status: 302, headers: { location: '/internal' } }]);
    await expect(
      new SafeHttpClient(new SsrfGuard({ resolver: rebindingResolver }), transport).get(
        'https://start.example/',
      ),
    ).rejects.toMatchObject({ code: 'PRIVATE_TARGET_FORBIDDEN' });
    expect(transport.calls).toHaveLength(1);
  });

  it('propagates caller cancellation as ABORTED rather than a retryable timeout', async () => {
    let requestStarted = (): void => undefined;
    const started = new Promise<void>((resolve) => {
      requestStarted = resolve;
    });
    class AbortAwareTransport implements PinnedTransport {
      async request(input: PinnedRequestInput): Promise<PinnedTransportResponse> {
        requestStarted();
        await new Promise<void>((_resolve, reject) => {
          input.signal.addEventListener(
            'abort',
            () => reject(new CrawlerError('ABORTED', 'caller aborted')),
            { once: true },
          );
        });
        throw new Error('unreachable');
      }
    }
    const controller = new AbortController();
    const pending = new SafeHttpClient(new SsrfGuard({ resolver }), new AbortAwareTransport()).get(
      'https://start.example/',
      { signal: controller.signal },
    );
    await started;
    controller.abort();
    await expect(pending).rejects.toMatchObject({
      code: 'ABORTED',
      retryable: false,
    });
  });
});
