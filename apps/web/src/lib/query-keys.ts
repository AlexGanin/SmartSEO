export const queryKeys = {
  auth: ['auth'] as const,
  projects: (workspaceId: string) => ['projects', workspaceId] as const,
  project: (projectId: string) => ['project', projectId] as const,
  sites: (projectId: string) => ['sites', projectId] as const,
  site: (siteId: string) => ['site', siteId] as const,
  siteSettings: (siteId: string) => ['site-settings', siteId] as const,
  crawlRuns: (siteId: string) => ['crawl-runs', siteId] as const,
  crawlRun: (crawlRunId: string) => ['crawl-run', crawlRunId] as const,
  pages: (siteId: string) => ['pages', siteId] as const,
  auditPages: (siteId: string, query: object) => ['audit-pages', siteId, query] as const,
  dashboard: (siteId: string) => ['site-dashboard', siteId] as const,
  pageDetail: (pageId: string) => ['page-detail', pageId] as const,
  pageSnapshots: (pageId: string, cursor?: string) =>
    ['page-snapshots', pageId, cursor ?? 'first'] as const,
  crawlHistory: (siteId: string, query: object) => ['crawl-history', siteId, query] as const,
  crawlDetail: (crawlRunId: string) => ['crawl-detail', crawlRunId] as const,
  crawlChanges: (crawlRunId: string, cursor?: string) =>
    ['crawl-changes', crawlRunId, cursor ?? 'first'] as const,
};
