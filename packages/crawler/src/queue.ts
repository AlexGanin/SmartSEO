export const CRAWL_ORCHESTRATION_QUEUE = 'crawl-orchestration';
export const CRAWL_PAGES_QUEUE = 'crawl-pages';
export const CRAWL_FINALIZATION_QUEUE = 'crawl-finalization';

export const CRAWL_ORCHESTRATION_JOB = 'orchestrate-crawl';
export const CRAWL_PAGE_JOB = 'crawl-page';
export const CRAWL_FINALIZATION_JOB = 'finalize-crawl';

export const CRAWL_JOB_ATTEMPTS = 4;
export const CRAWL_JOB_TIMEOUT_MS = 120_000;

export function orchestrationJobId(crawlRunId: string): string {
  return `crawl-orchestration-${crawlRunId}`;
}

export function pageJobId(frontierEntryId: string): string {
  return `crawl-page-${frontierEntryId}`;
}

export function finalizationJobId(crawlRunId: string): string {
  return `crawl-finalization-${crawlRunId}`;
}

export function crawlJobOptions(jobId: string) {
  return {
    jobId,
    attempts: CRAWL_JOB_ATTEMPTS,
    backoff: { type: 'exponential' as const, delay: 1_000, jitter: 0.5 },
    removeOnComplete: true,
    removeOnFail: true,
  };
}
