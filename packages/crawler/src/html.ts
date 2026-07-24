import { createHash } from 'node:crypto';

import { load } from 'cheerio';

import { normalizeUrl, type CrawlScope, isUrlInScope } from './url.js';

export interface ExtractedLink {
  url: string;
  type: 'INTERNAL' | 'EXTERNAL';
  rel: readonly string[];
  anchorText: string | null;
}

export interface HtmlAnalysis {
  title: string | null;
  description: string | null;
  h1: readonly string[];
  canonicalUrl: string | null;
  metaRobots: readonly string[];
  language: string | null;
  wordCount: number;
  links: readonly ExtractedLink[];
  linksTruncated: boolean;
  internalLinksCount: number;
  externalLinksCount: number;
  contentHash: string;
  seoHash: string;
}

export interface AnalyzeHtmlOptions {
  documentUrl: string;
  ignoredQueryParams?: readonly string[];
  maxLinks?: number;
  scope: CrawlScope;
}

function clean(value: string | undefined, maximumLength: number): string | null {
  const normalized = value?.replace(/\s+/gu, ' ').trim();
  return normalized === undefined || normalized === '' ? null : normalized.slice(0, maximumLength);
}

function directives(value: string | undefined): string[] {
  return [
    ...new Set(
      (value ?? '')
        .split(/[,\s]+/u)
        .map((part) => part.trim().toLowerCase())
        .filter(Boolean)
        .map((directive) => directive.slice(0, 255))
        .slice(0, 100),
    ),
  ];
}

function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

export function analyzeHtml(body: Buffer | string, options: AnalyzeHtmlOptions): HtmlAnalysis {
  const raw = typeof body === 'string' ? body : body.toString('utf8');
  const $ = load(raw);
  const title = clean($('title').first().text(), 2_000);
  const description = clean($('meta[name="description" i]').first().attr('content'), 5_000);
  const h1 = $('h1')
    .map((_index, element) => clean($(element).text(), 2_000))
    .get()
    .filter((value): value is string => value !== null)
    .slice(0, 100);
  const canonicalHref = $('link[rel~="canonical" i]').first().attr('href');
  let canonicalUrl: string | null = null;
  if (canonicalHref !== undefined) {
    try {
      const normalizedCanonical = normalizeUrl(canonicalHref, {
        baseUrl: options.documentUrl,
        ...(options.ignoredQueryParams === undefined
          ? {}
          : { ignoredQueryParams: options.ignoredQueryParams }),
      });
      canonicalUrl = normalizedCanonical.length <= 2_048 ? normalizedCanonical : null;
    } catch {
      canonicalUrl = null;
    }
  }
  const metaRobots = directives($('meta[name="robots" i]').attr('content'));
  const language = clean($('html').attr('lang'), 100);
  $('script, style, noscript, template').remove();
  const visibleText = $('body').text().replace(/\s+/gu, ' ').trim();
  const wordCount = visibleText === '' ? 0 : visibleText.split(/\s+/u).length;
  const links: ExtractedLink[] = [];
  let linksTruncated = false;
  const maxLinks = Math.max(0, Math.min(options.maxLinks ?? 10_000, 100_000));
  $('a[href]').each((_index, element) => {
    const href = $(element).attr('href');
    if (href === undefined) {
      return;
    }
    try {
      const url = normalizeUrl(href, {
        baseUrl: options.documentUrl,
        ...(options.ignoredQueryParams === undefined
          ? {}
          : { ignoredQueryParams: options.ignoredQueryParams }),
      });
      if (url.length > 2_048) {
        return;
      }
      if (links.length >= maxLinks) {
        linksTruncated = true;
        return;
      }
      links.push({
        url,
        type: isUrlInScope(url, options.scope) ? 'INTERNAL' : 'EXTERNAL',
        rel: directives($(element).attr('rel')),
        anchorText: clean($(element).text(), 2_000),
      });
    } catch {
      // Non-HTTP and malformed links are deliberately ignored.
    }
  });
  const internalLinksCount = links.filter(({ type }) => type === 'INTERNAL').length;
  const externalLinksCount = links.length - internalLinksCount;
  const seoShape = JSON.stringify({
    title,
    description,
    h1,
    canonicalUrl,
    metaRobots,
    language,
  });
  return {
    title,
    description,
    h1,
    canonicalUrl,
    metaRobots,
    language,
    wordCount,
    links,
    linksTruncated,
    internalLinksCount,
    externalLinksCount,
    contentHash: sha256(raw),
    seoHash: sha256(seoShape),
  };
}
