import { CrawlRunsService } from '../../src/crawl-runs/crawl-runs.service.js';
import type { CrawlRunsRepository } from '../../src/crawl-runs/crawl-runs.repository.js';
import type { CrawlQueueService } from '../../src/queue/queue.service.js';
import type { RolePolicyService } from '../../src/workspaces/role-policy.service.js';

describe('CrawlRunsService comparison eligibility', () => {
  it('rejects comparison for a completed non-full run before reading its summary', async () => {
    let summaryReads = 0;
    const repository = {
      findAccessible() {
        return Promise.resolve({
          id: 'ca09583c-160d-43a5-a5a8-81dd4013bf21',
          workspaceId: 'ba09583c-160d-43a5-a5a8-81dd4013bf22',
          siteId: 'aa09583c-160d-43a5-a5a8-81dd4013bf23',
          status: 'COMPLETED',
          isFullCrawl: false,
        });
      },
      findSummary() {
        summaryReads += 1;
        return Promise.resolve(null);
      },
    } as unknown as CrawlRunsRepository;
    const service = new CrawlRunsService(
      repository,
      {} as CrawlQueueService,
      {} as RolePolicyService,
    );

    await expect(
      service.changes('ca09583c-160d-43a5-a5a8-81dd4013bf21', 'user-id', { limit: 50 }),
    ).rejects.toMatchObject({
      code: 'CRAWL_COMPARISON_UNAVAILABLE',
      status: 409,
    });
    expect(summaryReads).toBe(0);
  });
});
