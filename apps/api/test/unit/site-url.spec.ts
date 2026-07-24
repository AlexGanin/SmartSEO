import { SiteUrlService } from '../../src/sites/site-url.service.js';

describe('SiteUrlService', () => {
  const urls = new SiteUrlService();

  it('normalizes scheme, IDN host, standard port and fragment without changing path case', () => {
    expect(urls.normalize('HTTPS://ПРИМЕР.РФ:443/Case/Path/?utm_source=x#fragment')).toEqual({
      baseUrl: 'https://xn--e1afmkfd.xn--p1ai/Case/Path/?utm_source=x',
      normalizedHost: 'xn--e1afmkfd.xn--p1ai',
      defaultScheme: 'HTTPS',
    });
  });

  it.each(['ftp://example.com/', 'https://user:password@example.com/', 'not a url'])(
    'rejects unsafe site input %s',
    (input) => {
      expect(() => urls.normalize(input)).toThrow(
        expect.objectContaining({ code: 'INVALID_SITE_URL' }),
      );
    },
  );

  it.each([
    'https://bad_name.example/',
    'https://-bad.example/',
    'https://bad-.example/',
    'https://a..example/',
  ])('rejects an invalid hostname %s', (input) => {
    expect(() => urls.normalize(input)).toThrow(
      expect.objectContaining({ code: 'INVALID_SITE_URL' }),
    );
  });

  it('canonicalizes a fully-qualified trailing dot before duplicate identity checks', () => {
    expect(urls.normalize('https://Example.COM./Path')).toMatchObject({
      baseUrl: 'https://example.com/Path',
      normalizedHost: 'example.com',
    });
  });

  it('keeps a non-default port in the normalized host identity', () => {
    expect(urls.normalize('https://example.com:8443/')).toMatchObject({
      normalizedHost: 'example.com:8443',
    });
  });
});
