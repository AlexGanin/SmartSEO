import {
  MAX_CRAWL_URL_LENGTH,
  SsrfGuard,
  isPathExcluded,
  isPublicAddress,
  isUrlInScope,
  normalizeUrl,
  type DnsResolver,
} from '../src/index.js';

describe('URL normalization edge cases', () => {
  it.each([
    ['HTTP://EXAMPLE.COM:80', undefined, undefined, 'http://example.com/'],
    [
      'https://[2001:4860:4860::8888]:443/a',
      undefined,
      undefined,
      'https://[2001:4860:4860::8888]/a',
    ],
    [
      '../Child?UTM_Source=ad&utm_medium=cpc&keep=One&keep=Two#part',
      'https://Example.COM/Case/current',
      ['utm_*'],
      'https://example.com/Child?keep=One&keep=Two',
    ],
    [
      'https://example.com/Case/Path/?gclid=one&GCLID=two&x=A',
      undefined,
      ['gclid'],
      'https://example.com/Case/Path/?x=A',
    ],
  ] as const)(
    'normalizes %s without changing significant path/query data',
    (input, baseUrl, ignoredQueryParams, expected) => {
      expect(
        normalizeUrl(input, {
          ...(baseUrl === undefined ? {} : { baseUrl }),
          ...(ignoredQueryParams === undefined ? {} : { ignoredQueryParams }),
        }),
      ).toBe(expected);
    },
  );

  it('rejects a URL whose serialized representation exceeds the crawler limit', () => {
    const oversized = `https://example.com/${'a'.repeat(MAX_CRAWL_URL_LENGTH)}`;
    expect(() => normalizeUrl(oversized)).toThrow('URL exceeds the crawler length limit');
  });

  it.each([
    ['https://example.com/private/a', ['/private/*'], true],
    ['https://example.com/private/a', ['/private/?'], true],
    ['https://example.com/private/ab', ['/private/?'], false],
    ['https://example.com/Case', ['/case'], false],
    ['https://example.com/catalog/a', ['  ', '/admin/*'], false],
  ] as const)('matches excluded path globs for %s', (url, patterns, expected) => {
    expect(isPathExcluded(url, patterns)).toBe(expected);
  });

  it('supports subdomain scope without accepting suffix-confusion hosts', () => {
    const scope = {
      baseHost: 'Example.COM',
      allowedHosts: ['STATIC.EXAMPLE.NET'],
      followSubdomains: true,
    };
    expect(isUrlInScope('https://deep.sub.example.com/a', scope)).toBe(true);
    expect(isUrlInScope('https://static.example.net/a', scope)).toBe(true);
    expect(isUrlInScope('https://example.com.attacker.test/a', scope)).toBe(false);
  });
});

describe('SSRF guard edge cases', () => {
  it.each([
    '172.16.0.1',
    '172.31.255.255',
    '192.168.0.1',
    '198.51.100.1',
    '240.0.0.1',
    '64:ff9b::808:808',
    '64:ff9b:1::1',
    '100::1',
    '100:0:0:1::1',
    '2001:2::1',
    '2001:10::1',
    '2001:20::1',
    '2001:30::1',
    '2620:4f:8000::1',
    '3fff::1',
    '5f00::1',
    'fec0::1',
    'not-an-address',
  ])('blocks non-public or invalid address %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it('rejects non-standard ports before DNS resolution', async () => {
    let resolveCalls = 0;
    const resolve: DnsResolver['resolve'] = async () => {
      resolveCalls += 1;
      return [];
    };
    await expect(
      new SsrfGuard({ resolver: { resolve } }).validate('https://example.com:8443/'),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_PORT' });
    expect(resolveCalls).toBe(0);
  });

  it('rejects an empty DNS result as retryable', async () => {
    const resolver: DnsResolver = {
      async resolve() {
        return [];
      },
    };
    await expect(
      new SsrfGuard({ resolver }).validate('https://example.com/'),
    ).rejects.toMatchObject({ code: 'DNS_FAILED', retryable: true });
  });

  it('keeps every validated DNS answer but pins one already-validated address', async () => {
    const resolver: DnsResolver = {
      async resolve() {
        return [
          { address: '8.8.8.8', family: 4 },
          { address: '2606:4700:4700::1111', family: 6 },
        ];
      },
    };
    await expect(
      new SsrfGuard({ resolver }).validate('https://example.com/'),
    ).resolves.toMatchObject({
      addresses: [
        { address: '8.8.8.8', family: 4 },
        { address: '2606:4700:4700::1111', family: 6 },
      ],
      pinnedAddress: { address: '8.8.8.8', family: 4 },
    });
  });

  it('rejects mixed DNS answers when an IPv6 special-use address is present', async () => {
    const resolver: DnsResolver = {
      async resolve() {
        return [
          { address: '8.8.8.8', family: 4 },
          { address: '64:ff9b:1::1', family: 6 },
        ];
      },
    };
    await expect(
      new SsrfGuard({ resolver }).validate('https://example.com/'),
    ).rejects.toMatchObject({ code: 'PRIVATE_TARGET_FORBIDDEN' });
  });

  it('allows loopback only when the explicit non-production override is enabled', async () => {
    const resolver: DnsResolver = {
      async resolve() {
        return [{ address: '127.0.0.1', family: 4 }];
      },
    };
    await expect(
      new SsrfGuard({
        allowPrivateTargets: true,
        environment: 'test',
        resolver,
      }).validate('http://fixture.test/'),
    ).resolves.toMatchObject({
      pinnedAddress: { address: '127.0.0.1', family: 4 },
    });
  });

  it('rejects a private-target override when the environment is not explicit', () => {
    expect(
      () =>
        new SsrfGuard({
          allowPrivateTargets: true,
          resolver: {
            async resolve() {
              return [{ address: '127.0.0.1', family: 4 }];
            },
          },
        }),
    ).toThrow('allowed only in development or test');
  });
});
