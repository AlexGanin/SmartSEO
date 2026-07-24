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
};
