import { Inject, Injectable } from '@nestjs/common';
import {
  CrawlerError,
  SafeHttpClient,
  SsrfGuard,
  parseRobots,
  type ParsedRobots,
} from '@smart-seo/crawler';

import { WORKER_CONFIG, type WorkerConfig } from '../config/worker-config.js';

@Injectable()
export class CrawlerRuntimeService {
  readonly pages: SafeHttpClient;
  readonly metadata: SafeHttpClient;
  private readonly robotsByOrigin = new Map<
    string,
    { expiresAt: number; value: Promise<ParsedRobots> }
  >();

  constructor(@Inject(WORKER_CONFIG) readonly config: WorkerConfig) {
    const guard = new SsrfGuard({
      environment: config.nodeEnv,
      allowPrivateTargets: config.allowPrivateCrawlTargets,
    });
    const commonLimits = {
      connectTimeoutMs: config.connectTimeoutMs,
      headersTimeoutMs: config.headersTimeoutMs,
      bodyTimeoutMs: config.bodyTimeoutMs,
      overallTimeoutMs: config.overallTimeoutMs,
      maxHeaderBytes: config.maxHeaderBytes,
    };
    this.pages = new SafeHttpClient(guard, undefined, {
      ...commonLimits,
      maxBodyBytes: config.maxBodyBytes,
      maxDecompressedBytes: config.maxBodyBytes,
    });
    this.metadata = new SafeHttpClient(guard, undefined, {
      ...commonLimits,
      maxBodyBytes: config.maxSitemapBytes,
      maxDecompressedBytes: config.maxSitemapBytes,
    });
  }

  async robotsFor(
    pageUrl: string,
    baseUrl: string,
    baseRobotsText: string,
    userAgent: string,
    requestTimeoutMs: number,
  ): Promise<ParsedRobots> {
    const origin = new URL(pageUrl).origin;
    const robotsUrl = new URL('/robots.txt', origin).href;
    if (origin === new URL(baseUrl).origin) {
      return parseRobots(robotsUrl, baseRobotsText);
    }

    const cacheKey = `${origin}\u0000${userAgent}`;
    const existing = this.robotsByOrigin.get(cacheKey);
    if (existing !== undefined && existing.expiresAt > Date.now()) {
      return existing.value;
    }
    const pending = this.fetchRobots(robotsUrl, userAgent, requestTimeoutMs).catch(
      (error: unknown) => {
        this.robotsByOrigin.delete(cacheKey);
        throw error;
      },
    );
    this.robotsByOrigin.set(cacheKey, {
      expiresAt: Date.now() + 5 * 60_000,
      value: pending,
    });
    return pending;
  }

  private async fetchRobots(
    robotsUrl: string,
    userAgent: string,
    requestTimeoutMs: number,
  ): Promise<ParsedRobots> {
    const response = await this.metadata.get(robotsUrl, {
      overallTimeoutMs: requestTimeoutMs,
      allowedContentTypes: ['text/plain', 'text/html', 'application/octet-stream'],
      acceptMissingContentType: true,
      redirectScope: {
        baseHost: new URL(robotsUrl).hostname,
        allowedHosts: [],
        followSubdomains: false,
      },
      redirectPolicy: (target) => target.pathname === '/robots.txt',
      headers: { 'user-agent': userAgent, accept: 'text/plain,*/*;q=0.1' },
    });
    if (response.status >= 500) {
      throw new CrawlerError(
        'FETCH_FAILED',
        'robots.txt temporarily unavailable',
        true,
        response.status,
      );
    }
    if (response.status === 401 || response.status === 403) {
      return parseRobots(robotsUrl, 'User-agent: *\nDisallow: /');
    }
    if (response.status < 200 || response.status >= 300) {
      return parseRobots(robotsUrl, '');
    }
    return parseRobots(robotsUrl, response.body.toString('utf8'));
  }
}
