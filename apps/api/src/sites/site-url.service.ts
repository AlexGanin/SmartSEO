import { isIP } from 'node:net';

import { Injectable } from '@nestjs/common';
import type { SiteDefaultScheme } from '@smart-seo/contracts';

import { DomainError } from '../common/domain-error.js';

export interface NormalizedSiteUrl {
  baseUrl: string;
  normalizedHost: string;
  defaultScheme: SiteDefaultScheme;
}

function invalidHostname(): never {
  throw new DomainError('INVALID_SITE_URL', 'URL сайта должен содержать корректный hostname', 400);
}

function normalizeHostname(hostname: string): string {
  const lower = hostname.toLowerCase();
  const ipCandidate = lower.startsWith('[') && lower.endsWith(']') ? lower.slice(1, -1) : lower;
  if (isIP(ipCandidate) !== 0) {
    return lower;
  }

  const canonical = lower.endsWith('.') ? lower.slice(0, -1) : lower;
  const labels = canonical.split('.');
  if (
    canonical.length === 0 ||
    canonical.length > 253 ||
    labels.some(
      (label) =>
        label.length === 0 ||
        label.length > 63 ||
        !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/u.test(label),
    )
  ) {
    return invalidHostname();
  }
  return canonical;
}

@Injectable()
export class SiteUrlService {
  normalize(input: string): NormalizedSiteUrl {
    let url: URL;
    try {
      url = new URL(input.trim());
    } catch {
      throw new DomainError('INVALID_SITE_URL', 'Укажите корректный URL сайта', 400);
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new DomainError('INVALID_SITE_URL', 'Разрешены только HTTP и HTTPS URL', 400);
    }
    if (url.username !== '' || url.password !== '') {
      throw new DomainError('INVALID_SITE_URL', 'URL сайта не должен содержать credentials', 400);
    }
    url.protocol = url.protocol.toLowerCase();
    url.hostname = normalizeHostname(url.hostname);
    url.hash = '';
    if (
      (url.protocol === 'http:' && url.port === '80') ||
      (url.protocol === 'https:' && url.port === '443')
    ) {
      url.port = '';
    }

    return {
      baseUrl: url.toString(),
      normalizedHost: url.host,
      defaultScheme: url.protocol === 'https:' ? 'HTTPS' : 'HTTP',
    };
  }
}
