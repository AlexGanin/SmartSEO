'use client';

import {
  apiErrorSchema,
  authViewSchema,
  crawlRunAcceptedSchema,
  crawlRunChangesQuerySchema,
  crawlRunChangesResponseSchema,
  crawlRunDetailSchema,
  crawlRunHistoryConnectionSchema,
  crawlRunHistoryListQuerySchema,
  crawlRunViewSchema,
  createProjectRequestSchema,
  createSiteRequestSchema,
  csrfTokenResponseSchema,
  pageAuditConnectionSchema,
  pageAuditListQuerySchema,
  pageDetailViewSchema,
  pageSnapshotHistoryConnectionSchema,
  pageSnapshotListQuerySchema,
  projectConnectionSchema,
  projectViewSchema,
  siteConnectionSchema,
  siteDashboardSchema,
  siteSettingsViewSchema,
  siteViewSchema,
  updateProjectRequestSchema,
  updateSiteRequestSchema,
  updateSiteSettingsRequestSchema,
  workspaceListResponseSchema,
  type AuthView,
  type Connection,
  type CrawlRunAccepted,
  type CrawlRunChangesQuery,
  type CrawlRunChangesResponse,
  type CrawlRunDetail,
  type CrawlRunHistoryConnection,
  type CrawlRunHistoryListQuery,
  type CrawlRunView,
  type CreateProjectRequest,
  type CreateSiteRequest,
  type LoginRequest,
  type PageAuditConnection,
  type PageAuditListQuery,
  type PageDetailView,
  type PageSnapshotHistoryConnection,
  type ProjectView,
  type SiteSettingsView,
  type SiteDashboard,
  type SiteView,
  type UpdateProjectRequest,
  type UpdateSiteRequest,
  type UpdateSiteSettingsRequest,
  type WorkspaceListResponse,
} from '@smart-seo/contracts';

function resolveApiPrefix(configuredValue: string | undefined): string {
  const configuredPrefix = configuredValue?.trim().replace(/\/+$/, '');
  return configuredPrefix || '/api/v1';
}

const API_PREFIX = resolveApiPrefix(process.env['NEXT_PUBLIC_API_URL']);
let csrfToken: string | null = null;
let csrfRequest: Promise<string> | null = null;
let refreshRequest: Promise<void> | null = null;

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

async function readCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken;
  csrfRequest ??= fetch(`${API_PREFIX}/auth/csrf`, {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })
    .then(async (response) => {
      if (!response.ok) throw await toApiError(response);
      return csrfTokenResponseSchema.parse(await response.json()).csrfToken;
    })
    .then((token) => {
      csrfToken = token;
      return token;
    })
    .finally(() => {
      csrfRequest = null;
    });
  return csrfRequest;
}

async function toApiError(response: Response): Promise<ApiClientError> {
  const fallback = `Запрос завершился с ошибкой (${response.status})`;
  try {
    const parsed = apiErrorSchema.safeParse(await response.json());
    if (parsed.success) {
      return new ApiClientError(
        parsed.data.error.message,
        parsed.data.error.code,
        response.status,
        parsed.data.error.requestId,
      );
    }
  } catch {
    // Response is intentionally reduced to a safe, generic message.
  }
  return new ApiClientError(fallback, 'UNEXPECTED_API_RESPONSE', response.status);
}

async function refreshSession(): Promise<void> {
  refreshRequest ??= (async () => {
    const token = await readCsrfToken();
    const response = await fetch(`${API_PREFIX}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'X-CSRF-Token': token },
    }).finally(() => {
      csrfToken = null;
    });
    if (!response.ok) throw await toApiError(response);
  })().finally(() => {
    refreshRequest = null;
  });
  return refreshRequest;
}

interface RuntimeSchema<T> {
  parse(input: unknown): T;
}

interface RequestOptions<T> {
  body?: unknown | undefined;
  method?: 'GET' | 'POST' | 'PATCH' | undefined;
  retryAuth?: boolean | undefined;
  schema?: RuntimeSchema<T> | undefined;
}

async function apiRequest<T = undefined>(
  path: string,
  { body, method = 'GET', retryAuth = true, schema }: RequestOptions<T> = {},
): Promise<T> {
  const isMutation = method !== 'GET';
  const token = isMutation ? await readCsrfToken() : null;
  const response = await fetch(`${API_PREFIX}${path}`, {
    method,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { 'X-CSRF-Token': token } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  const canRefresh = path === '/auth/me' || !path.startsWith('/auth/');
  if (response.status === 401 && retryAuth && canRefresh) {
    await refreshSession();
    return apiRequest(path, { body, method, retryAuth: false, schema });
  }
  if (!response.ok) throw await toApiError(response);
  if (!schema) return undefined as T;
  return schema.parse(await response.json());
}

function queryString(values: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const result = params.toString();
  return result ? `?${result}` : '';
}

export const api = {
  async login(input: LoginRequest): Promise<AuthView> {
    const result = await apiRequest('/auth/login', {
      method: 'POST',
      body: input,
      schema: authViewSchema,
    });
    csrfToken = null;
    return result;
  },
  async logout(): Promise<void> {
    try {
      await apiRequest('/auth/logout', { method: 'POST', retryAuth: false });
    } finally {
      csrfToken = null;
    }
  },
  me(): Promise<AuthView> {
    return apiRequest('/auth/me', { schema: authViewSchema });
  },
  workspaces(): Promise<WorkspaceListResponse> {
    return apiRequest('/workspaces', { schema: workspaceListResponseSchema });
  },
  projects(workspaceId: string) {
    return apiRequest(`/workspaces/${encodeURIComponent(workspaceId)}/projects`, {
      schema: projectConnectionSchema,
    });
  },
  project(projectId: string): Promise<ProjectView> {
    return apiRequest(`/projects/${encodeURIComponent(projectId)}`, { schema: projectViewSchema });
  },
  createProject(workspaceId: string, input: CreateProjectRequest): Promise<ProjectView> {
    const body = createProjectRequestSchema.parse(input);
    return apiRequest(`/workspaces/${encodeURIComponent(workspaceId)}/projects`, {
      method: 'POST',
      body,
      schema: projectViewSchema,
    });
  },
  updateProject(projectId: string, input: UpdateProjectRequest): Promise<ProjectView> {
    return apiRequest(`/projects/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      body: updateProjectRequestSchema.parse(input),
      schema: projectViewSchema,
    });
  },
  sites(projectId: string) {
    return apiRequest(`/projects/${encodeURIComponent(projectId)}/sites`, {
      schema: siteConnectionSchema,
    });
  },
  site(siteId: string): Promise<SiteView> {
    return apiRequest(`/sites/${encodeURIComponent(siteId)}`, { schema: siteViewSchema });
  },
  createSite(projectId: string, input: CreateSiteRequest): Promise<SiteView> {
    return apiRequest(`/projects/${encodeURIComponent(projectId)}/sites`, {
      method: 'POST',
      body: createSiteRequestSchema.parse(input),
      schema: siteViewSchema,
    });
  },
  updateSite(siteId: string, input: UpdateSiteRequest): Promise<SiteView> {
    return apiRequest(`/sites/${encodeURIComponent(siteId)}`, {
      method: 'PATCH',
      body: updateSiteRequestSchema.parse(input),
      schema: siteViewSchema,
    });
  },
  siteSettings(siteId: string): Promise<SiteSettingsView> {
    return apiRequest(`/sites/${encodeURIComponent(siteId)}/settings`, {
      schema: siteSettingsViewSchema,
    });
  },
  updateSiteSettings(siteId: string, input: UpdateSiteSettingsRequest): Promise<SiteSettingsView> {
    return apiRequest(`/sites/${encodeURIComponent(siteId)}/settings`, {
      method: 'PATCH',
      body: updateSiteSettingsRequestSchema.parse(input),
      schema: siteSettingsViewSchema,
    });
  },
  crawlRuns(siteId: string, limit = 20): Promise<Connection<CrawlRunView>> {
    return apiRequest(
      `/sites/${encodeURIComponent(siteId)}/crawl-runs?limit=${encodeURIComponent(String(limit))}`,
      { schema: crawlRunHistoryConnectionSchema },
    );
  },
  crawlRunHistory(
    siteId: string,
    input: CrawlRunHistoryListQuery,
  ): Promise<CrawlRunHistoryConnection> {
    const query = crawlRunHistoryListQuerySchema.parse(input);
    return apiRequest(`/sites/${encodeURIComponent(siteId)}/crawl-runs${queryString(query)}`, {
      schema: crawlRunHistoryConnectionSchema,
    });
  },
  dashboard(siteId: string): Promise<SiteDashboard> {
    return apiRequest(`/sites/${encodeURIComponent(siteId)}/dashboard`, {
      schema: siteDashboardSchema,
    });
  },
  crawlRunDetail(crawlRunId: string): Promise<CrawlRunDetail> {
    return apiRequest(`/crawl-runs/${encodeURIComponent(crawlRunId)}`, {
      schema: crawlRunDetailSchema,
    });
  },
  crawlRunChanges(
    crawlRunId: string,
    input: CrawlRunChangesQuery,
  ): Promise<CrawlRunChangesResponse> {
    const query = crawlRunChangesQuerySchema.parse(input);
    return apiRequest(
      `/crawl-runs/${encodeURIComponent(crawlRunId)}/changes${queryString(query)}`,
      { schema: crawlRunChangesResponseSchema },
    );
  },
  crawlRun(crawlRunId: string): Promise<CrawlRunView> {
    return apiRequest(`/crawl-runs/${encodeURIComponent(crawlRunId)}`, {
      schema: crawlRunViewSchema,
    });
  },
  startCrawl(siteId: string): Promise<CrawlRunAccepted> {
    return apiRequest(`/sites/${encodeURIComponent(siteId)}/crawl-runs`, {
      method: 'POST',
      schema: crawlRunAcceptedSchema,
    });
  },
  cancelCrawl(crawlRunId: string): Promise<CrawlRunView> {
    return apiRequest(`/crawl-runs/${encodeURIComponent(crawlRunId)}/cancel`, {
      method: 'POST',
      schema: crawlRunViewSchema,
    });
  },
  pages(siteId: string, limit = 6) {
    return apiRequest(
      `/sites/${encodeURIComponent(siteId)}/pages?limit=${encodeURIComponent(String(limit))}`,
      { schema: pageAuditConnectionSchema },
    );
  },
  auditPages(siteId: string, input: PageAuditListQuery): Promise<PageAuditConnection> {
    const query = pageAuditListQuerySchema.parse(input);
    return apiRequest(`/sites/${encodeURIComponent(siteId)}/pages${queryString(query)}`, {
      schema: pageAuditConnectionSchema,
    });
  },
  pageDetail(pageId: string): Promise<PageDetailView> {
    return apiRequest(`/pages/${encodeURIComponent(pageId)}`, { schema: pageDetailViewSchema });
  },
  pageSnapshots(
    pageId: string,
    input: { cursor?: string | undefined; limit?: number | undefined },
  ): Promise<PageSnapshotHistoryConnection> {
    const query = pageSnapshotListQuerySchema.parse(input);
    return apiRequest(`/pages/${encodeURIComponent(pageId)}/snapshots${queryString(query)}`, {
      schema: pageSnapshotHistoryConnectionSchema,
    });
  },
};

export function resetApiMemoryForTests() {
  csrfToken = null;
  csrfRequest = null;
  refreshRequest = null;
}
