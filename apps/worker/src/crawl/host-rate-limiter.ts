import { Injectable } from '@nestjs/common';
import { CrawlerError } from '@smart-seo/crawler';

interface HostState {
  active: number;
  nextStartAt: number;
}

@Injectable()
export class HostRateLimiter {
  private readonly states = new Map<string, HostState>();

  async run<T>(
    host: string,
    requestsPerSecond: number,
    concurrency: number,
    operation: () => Promise<T>,
    deadlineAt?: number,
  ): Promise<T> {
    const state = this.states.get(host) ?? { active: 0, nextStartAt: 0 };
    this.states.set(host, state);
    const boundedConcurrency = Math.max(1, Math.min(Math.floor(concurrency), 100));
    while (state.active >= boundedConcurrency) {
      this.assertWithinDeadline(deadlineAt);
      await new Promise<void>((resolve) => setTimeout(resolve, 25));
    }
    state.active += 1;
    try {
      const boundedRps = Math.max(0.1, Math.min(requestsPerSecond, 100));
      const interval = Math.ceil(1_000 / boundedRps);
      const reservedStartAt = Math.max(Date.now(), state.nextStartAt);
      state.nextStartAt = reservedStartAt + interval;
      const waitMs = Math.max(0, reservedStartAt - Date.now());
      if (deadlineAt !== undefined && Date.now() + waitMs >= deadlineAt) {
        throw new CrawlerError(
          'RESPONSE_TIMEOUT',
          'Crawler page job exceeded its timeout while rate limited',
          true,
        );
      }
      if (waitMs > 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
      }
      this.assertWithinDeadline(deadlineAt);
      return await operation();
    } finally {
      state.active -= 1;
      if (state.active === 0 && state.nextStartAt < Date.now() - 60_000) {
        this.states.delete(host);
      }
    }
  }

  private assertWithinDeadline(deadlineAt: number | undefined): void {
    if (deadlineAt !== undefined && Date.now() >= deadlineAt) {
      throw new CrawlerError(
        'RESPONSE_TIMEOUT',
        'Crawler page job exceeded its timeout while rate limited',
        true,
      );
    }
  }
}
