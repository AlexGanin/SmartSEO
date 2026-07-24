import {
  SsrfGuard,
  SystemDnsResolver,
  isPublicAddress,
  isUrlInScope,
  normalizeUrl,
  type DnsResolver,
} from '../src/index.js';

describe('URL normalization and crawl scope', () => {
  it.each([
    ['HTTPS://EXAMPLE.COM:443', undefined, 'https://example.com/'],
    ['http://EXAMPLE.com:80/Case/', undefined, 'http://example.com/Case/'],
    [
      'https://пример.рф/Путь#fragment',
      undefined,
      'https://xn--e1afmkfd.xn--p1ai/%D0%9F%D1%83%D1%82%D1%8C',
    ],
    [
      '/Child/?utm_source=x&keep=A',
      'https://example.com/Base/',
      'https://example.com/Child/?keep=A',
    ],
    ['https://example.com/page', undefined, 'https://example.com/page'],
    ['https://example.com/page/', undefined, 'https://example.com/page/'],
  ] as const)('normalizes %s deterministically', (input, baseUrl, expected) => {
    expect(
      normalizeUrl(input, {
        ...(baseUrl === undefined ? {} : { baseUrl }),
        ignoredQueryParams: ['utm_*', 'gclid'],
      }),
    ).toBe(expected);
  });

  it.each(['ftp://example.com/', 'https://user:pass@example.com/', 'not a url'])(
    'rejects invalid input %s',
    (input) => {
      expect(() => normalizeUrl(input)).toThrow();
    },
  );

  it('keeps host scope explicit', () => {
    const scope = {
      baseHost: 'example.com',
      allowedHosts: ['cdn.example.net'],
      followSubdomains: false,
    };
    expect(isUrlInScope('https://example.com/a', scope)).toBe(true);
    expect(isUrlInScope('https://cdn.example.net/a', scope)).toBe(true);
    expect(isUrlInScope('https://sub.example.com/a', scope)).toBe(false);
    expect(isUrlInScope('https://example.com.evil.test/a', scope)).toBe(false);
  });
});

describe('SSRF address classification', () => {
  it.each([
    '0.0.0.0',
    '127.0.0.1',
    '10.0.0.1',
    '100.64.0.1',
    '169.254.169.254',
    '192.0.2.1',
    '192.31.196.1',
    '192.52.193.1',
    '192.175.48.1',
    '198.18.0.1',
    '203.0.113.1',
    '224.0.0.1',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    'fc00::1',
    'fe80::1',
    '2001:db8::1',
    '2002::1',
    'ff02::1',
  ])('blocks special-use address %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])('allows public address %s', (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  it('rejects a hostname when any DNS answer is non-public', async () => {
    const resolver: DnsResolver = {
      async resolve() {
        return [
          { address: '8.8.8.8', family: 4 },
          { address: '127.0.0.1', family: 4 },
        ];
      },
    };
    await expect(
      new SsrfGuard({ resolver }).validate('https://example.com/'),
    ).rejects.toMatchObject({
      code: 'PRIVATE_TARGET_FORBIDDEN',
    });
  });

  it('rejects private-target override in production', () => {
    expect(
      () =>
        new SsrfGuard({
          environment: 'production',
          allowPrivateTargets: true,
        }),
    ).toThrow('forbidden in production');
  });

  it('normalizes bracketed IPv6 literals in the system resolver', async () => {
    await expect(new SystemDnsResolver().resolve('[::1]')).resolves.toEqual([
      { address: '::1', family: 6 },
    ]);
  });
});
