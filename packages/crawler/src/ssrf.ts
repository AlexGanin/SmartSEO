import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

import ipaddr from 'ipaddr.js';

import { CrawlerError } from './errors.js';
import { parseHttpUrl } from './url.js';

export interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

export interface DnsResolver {
  resolve(hostname: string): Promise<readonly ResolvedAddress[]>;
}

export class SystemDnsResolver implements DnsResolver {
  async resolve(hostname: string): Promise<readonly ResolvedAddress[]> {
    const unwrappedHostname =
      hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
    if (isIP(unwrappedHostname) !== 0) {
      return [{ address: unwrappedHostname, family: isIP(unwrappedHostname) as 4 | 6 }];
    }
    try {
      const records = await lookup(unwrappedHostname, { all: true, verbatim: true });
      return records.map(({ address, family }) => {
        const detectedFamily = isIP(address);
        if (detectedFamily === 0 || detectedFamily !== family) {
          throw new CrawlerError('DNS_FAILED', 'DNS returned an invalid address family', true);
        }
        return { address, family: detectedFamily as 4 | 6 };
      });
    } catch {
      throw new CrawlerError('DNS_FAILED', 'DNS resolution failed', true);
    }
  }
}

const BLOCKED_V4 = [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.31.196.0/24',
  '192.52.193.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '192.175.48.0/24',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/4',
  '240.0.0.0/4',
].map((range) => ipaddr.parseCIDR(range));

const BLOCKED_V6 = [
  '::/128',
  '::1/128',
  '64:ff9b::/96',
  '64:ff9b:1::/48',
  '100::/64',
  '100:0:0:1::/64',
  '2001::/23',
  '2001:db8::/32',
  '2002::/16',
  '2620:4f:8000::/48',
  '3fff::/20',
  '5f00::/16',
  'fc00::/7',
  'fe80::/10',
  'fec0::/10',
  'ff00::/8',
].map((range) => ipaddr.parseCIDR(range));

export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) {
    return false;
  }
  const parsed = ipaddr.parse(address);
  if (parsed instanceof ipaddr.IPv6 && parsed.isIPv4MappedAddress()) {
    return isPublicAddress(parsed.toIPv4Address().toString());
  }
  const blocked = parsed.kind() === 'ipv4' ? BLOCKED_V4 : BLOCKED_V6;
  return !blocked.some((range) => parsed.match(range));
}

export interface SsrfGuardOptions {
  allowPrivateTargets?: boolean;
  environment?: 'development' | 'test' | 'production';
  resolver?: DnsResolver;
}

export interface ValidatedTarget {
  url: URL;
  addresses: readonly ResolvedAddress[];
  pinnedAddress: ResolvedAddress;
}

export class SsrfGuard {
  private readonly allowPrivateTargets: boolean;
  private readonly resolver: DnsResolver;

  constructor(options: SsrfGuardOptions = {}) {
    if (
      options.allowPrivateTargets === true &&
      options.environment !== 'development' &&
      options.environment !== 'test'
    ) {
      throw new Error(
        'ALLOW_PRIVATE_CRAWL_TARGETS is forbidden in production and allowed only in development or test',
      );
    }
    this.allowPrivateTargets = options.allowPrivateTargets ?? false;
    this.resolver = options.resolver ?? new SystemDnsResolver();
  }

  async validate(input: string | URL): Promise<ValidatedTarget> {
    const url = parseHttpUrl(input);
    const effectivePort =
      url.port === '' ? (url.protocol === 'https:' ? 443 : 80) : Number(url.port);
    if (effectivePort !== 80 && effectivePort !== 443) {
      throw new CrawlerError('UNSUPPORTED_PORT', 'Only ports 80 and 443 are allowed');
    }
    const addresses = await this.resolver.resolve(url.hostname);
    if (addresses.length === 0) {
      throw new CrawlerError('DNS_FAILED', 'DNS returned no addresses', true);
    }
    if (!this.allowPrivateTargets && addresses.some(({ address }) => !isPublicAddress(address))) {
      throw new CrawlerError('PRIVATE_TARGET_FORBIDDEN', 'Target resolves to a non-public address');
    }
    return { url, addresses, pinnedAddress: addresses[0] as ResolvedAddress };
  }
}
