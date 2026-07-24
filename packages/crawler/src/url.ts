import { CrawlerError } from './errors.js';

export const MAX_CRAWL_URL_LENGTH = 2_048;

export interface NormalizeUrlOptions {
  baseUrl?: string | URL;
  ignoredQueryParams?: readonly string[];
}

function matchesIgnoredParameter(name: string, patterns: readonly string[]): boolean {
  const candidate = name.toLowerCase();
  return patterns.some((pattern) => {
    const normalized = pattern.toLowerCase();
    return normalized.endsWith('*')
      ? candidate.startsWith(normalized.slice(0, -1))
      : candidate === normalized;
  });
}

export function parseHttpUrl(input: string | URL, baseUrl?: string | URL): URL {
  let parsed: URL;
  try {
    parsed = input instanceof URL ? new URL(input.href) : new URL(input, baseUrl);
  } catch {
    throw new CrawlerError('INVALID_URL', 'URL is invalid');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new CrawlerError('UNSUPPORTED_PROTOCOL', 'Only HTTP and HTTPS URLs are supported');
  }
  if (parsed.username !== '' || parsed.password !== '') {
    throw new CrawlerError('INVALID_URL', 'URL credentials are not allowed');
  }
  if (parsed.href.length > MAX_CRAWL_URL_LENGTH) {
    throw new CrawlerError('INVALID_URL', 'URL exceeds the crawler length limit');
  }
  return parsed;
}

export function normalizeUrl(input: string | URL, options: NormalizeUrlOptions = {}): string {
  const parsed = parseHttpUrl(input, options.baseUrl);
  parsed.hash = '';
  if (
    (parsed.protocol === 'http:' && parsed.port === '80') ||
    (parsed.protocol === 'https:' && parsed.port === '443')
  ) {
    parsed.port = '';
  }
  for (const name of [...parsed.searchParams.keys()]) {
    if (matchesIgnoredParameter(name, options.ignoredQueryParams ?? [])) {
      parsed.searchParams.delete(name);
    }
  }
  if (parsed.pathname === '') {
    parsed.pathname = '/';
  }
  return parsed.href;
}

export interface CrawlScope {
  baseHost: string;
  allowedHosts: readonly string[];
  followSubdomains: boolean;
}

export function isUrlInScope(input: string | URL, scope: CrawlScope): boolean {
  const url = parseHttpUrl(input);
  const hostname = url.hostname.toLowerCase();
  const baseHost = scope.baseHost.toLowerCase();
  const explicitHosts = new Set(scope.allowedHosts.map((host) => host.toLowerCase()));
  return (
    hostname === baseHost ||
    explicitHosts.has(hostname) ||
    (scope.followSubdomains && hostname.endsWith(`.${baseHost}`))
  );
}

function matchesPathGlob(pathname: string, pattern: string): boolean {
  let pathIndex = 0;
  let patternIndex = 0;
  let starIndex = -1;
  let retryPathIndex = -1;

  while (pathIndex < pathname.length) {
    const token = pattern[patternIndex];
    if (token === '?' || token === pathname[pathIndex]) {
      pathIndex += 1;
      patternIndex += 1;
      continue;
    }
    if (token === '*') {
      starIndex = patternIndex;
      retryPathIndex = pathIndex;
      patternIndex += 1;
      continue;
    }
    if (starIndex !== -1) {
      patternIndex = starIndex + 1;
      retryPathIndex += 1;
      pathIndex = retryPathIndex;
      continue;
    }
    return false;
  }

  while (pattern[patternIndex] === '*') {
    patternIndex += 1;
  }
  return patternIndex === pattern.length;
}

export function isPathExcluded(input: string | URL, patterns: readonly string[]): boolean {
  const pathname = parseHttpUrl(input).pathname;
  return patterns.some((candidate) => {
    const pattern = candidate.trim();
    return pattern !== '' && matchesPathGlob(pathname, pattern);
  });
}
