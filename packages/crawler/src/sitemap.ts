import { gunzipSync } from 'node:zlib';

import { XMLParser } from 'fast-xml-parser';

import { CrawlerError } from './errors.js';

export interface SitemapDocument {
  type: 'urlset' | 'index';
  urls: readonly string[];
  truncated: boolean;
}

function values(input: unknown): unknown[] {
  return Array.isArray(input) ? input : input === undefined ? [] : [input];
}

function extractLocations(
  input: unknown,
  maximumLocations: number,
): { locations: string[]; truncated: boolean } {
  const locations: string[] = [];
  let truncated = false;
  for (const item of values(input)) {
    const location =
      typeof item === 'object' && item !== null && 'loc' in item
        ? (item as { loc?: unknown }).loc
        : undefined;
    if (typeof location === 'string' && location.length > 0) {
      if (locations.length >= maximumLocations) {
        truncated = true;
        break;
      }
      locations.push(location);
    }
  }
  return { locations, truncated };
}

export function decodeSitemapBody(
  body: Buffer,
  options: { gzip?: boolean; maxDecompressedBytes?: number } = {},
): Buffer {
  if (options.gzip !== true) {
    return body;
  }
  try {
    return gunzipSync(body, { maxOutputLength: options.maxDecompressedBytes ?? 10 * 1024 * 1024 });
  } catch {
    throw new CrawlerError('BODY_TOO_LARGE', 'Sitemap gzip payload is invalid or too large');
  }
}

export function parseSitemap(
  body: string,
  options: {
    maxLocations?: number;
    maxUrls?: number;
    maxSitemaps?: number;
  } = {},
): SitemapDocument {
  let parsed: unknown;
  try {
    parsed = new XMLParser({
      allowBooleanAttributes: false,
      ignoreAttributes: true,
      parseTagValue: false,
      processEntities: false,
      trimValues: true,
    }).parse(body);
  } catch {
    throw new CrawlerError('FETCH_FAILED', 'Sitemap XML is invalid');
  }
  if (typeof parsed !== 'object' || parsed === null) {
    throw new CrawlerError('FETCH_FAILED', 'Sitemap XML has no root element');
  }
  const root = parsed as { urlset?: { url?: unknown }; sitemapindex?: { sitemap?: unknown } };
  const defaultMaximum = Math.max(0, Math.floor(options.maxLocations ?? 50_000));
  if (root.urlset !== undefined) {
    const extracted = extractLocations(
      root.urlset.url,
      Math.max(0, Math.floor(options.maxUrls ?? defaultMaximum)),
    );
    return {
      type: 'urlset',
      urls: extracted.locations,
      truncated: extracted.truncated,
    };
  }
  if (root.sitemapindex !== undefined) {
    const extracted = extractLocations(
      root.sitemapindex.sitemap,
      Math.max(0, Math.floor(options.maxSitemaps ?? defaultMaximum)),
    );
    return {
      type: 'index',
      urls: extracted.locations,
      truncated: extracted.truncated,
    };
  }
  throw new CrawlerError('FETCH_FAILED', 'Unsupported sitemap document');
}
