import { Inject, Injectable } from '@nestjs/common';
import type {
  Connection,
  CrawlCoverageIssue,
  CrawlRunSummary,
  CreateSiteRequest,
  SiteListQuery,
  SiteDashboard,
  SiteSettingsView,
  SiteView,
  UpdateSiteRequest,
  UpdateSiteSettingsRequest,
} from '@smart-seo/contracts';
import { crawlCoverageIssueSchema } from '@smart-seo/contracts';
import { ScheduleValidationError, validateCrawlSchedule } from '@smart-seo/crawler';

import { DomainError } from '../common/domain-error.js';
import { decodeCursor, encodeCursor } from '../common/cursor-pagination.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { toCrawlRunView } from '../crawl-runs/crawl-runs.service.js';
import { ProjectsService } from '../projects/projects.service.js';
import { RolePolicyService } from '../workspaces/role-policy.service.js';
import { SiteUrlService } from './site-url.service.js';
import { SitesRepository } from './sites.repository.js';

type SiteRecord = Awaited<ReturnType<SitesRepository['create']>>;
type AccessibleSite = NonNullable<Awaited<ReturnType<SitesRepository['findAccessible']>>>;

function isUniqueConstraint(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function toSiteView(site: SiteRecord): SiteView {
  return {
    id: site.id,
    workspaceId: site.workspaceId,
    projectId: site.projectId,
    name: site.name,
    baseUrl: site.baseUrl,
    normalizedHost: site.normalizedHost,
    status: site.status,
    defaultScheme: site.defaultScheme,
    createdAt: site.createdAt.toISOString(),
    updatedAt: site.updatedAt.toISOString(),
  };
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function toCoverageIssues(value: unknown): CrawlCoverageIssue[] {
  return toStringArray(value).flatMap((item) => {
    const parsed = crawlCoverageIssueSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

function scheduleStatus(
  settings: NonNullable<AccessibleSite['settings']>,
): SiteSettingsView['scheduleStatus'] {
  if (!settings.crawlEnabled || settings.scheduleCron === null) {
    return 'DISABLED';
  }
  if (settings.scheduleErrorCode !== null) {
    return 'ERROR';
  }
  if (settings.scheduleRegisteredRevision === settings.scheduleRevision) {
    return 'ACTIVE';
  }
  return 'PENDING';
}

function toSettingsView(
  settings: NonNullable<AccessibleSite['settings']>,
  timezone: string,
): SiteSettingsView {
  return {
    siteId: settings.siteId,
    workspaceId: settings.workspaceId,
    crawlEnabled: settings.crawlEnabled,
    scheduleCron: settings.scheduleCron,
    maxPages: settings.maxPages,
    maxDepth: settings.maxDepth,
    requestsPerSecond: settings.requestsPerSecond,
    concurrency: settings.concurrency,
    requestTimeoutMs: settings.requestTimeoutMs,
    respectRobotsTxt: settings.respectRobotsTxt,
    followSubdomains: settings.followSubdomains,
    allowedHosts: toStringArray(settings.allowedHosts),
    excludedPathPatterns: toStringArray(settings.excludedPathPatterns),
    ignoredQueryParams: toStringArray(settings.ignoredQueryParams),
    userAgent: settings.userAgent,
    timezone,
    scheduleStatus: scheduleStatus(settings),
    scheduleRevision: settings.scheduleRevision,
    scheduleRegisteredRevision: settings.scheduleRegisteredRevision,
    scheduleRegisteredAt: settings.scheduleRegisteredAt?.toISOString() ?? null,
    scheduleNextRunAt: settings.scheduleNextRunAt?.toISOString() ?? null,
    scheduleErrorCode: settings.scheduleErrorCode,
    updatedAt: settings.updatedAt.toISOString(),
  };
}

function toSummary(
  summary: NonNullable<Awaited<ReturnType<SitesRepository['dashboardRuns']>>['summary']>,
): CrawlRunSummary {
  return {
    crawlRunId: summary.crawlRunId,
    baselineCrawlRunId: summary.baselineCrawlRunId,
    comparisonState: summary.comparisonState,
    removalsSuppressed: summary.removalsSuppressed,
    coverageIssues: toCoverageIssues(summary.coverageIssues),
    knownPages: summary.knownPages,
    indexablePages: summary.indexablePages,
    http2xx: summary.http2xx,
    http3xx: summary.http3xx,
    http4xx: summary.http4xx,
    http5xx: summary.http5xx,
    fetchErrors: summary.fetchErrors,
    noindexPages: summary.noindexPages,
    robotsBlockedPages: summary.robotsBlockedPages,
    canonicalToOtherPages: summary.canonicalToOtherPages,
    addedPages: summary.addedPages,
    removedPages: summary.removedPages,
    changedPages: summary.changedPages,
    createdAt: summary.createdAt.toISOString(),
  };
}

@Injectable()
export class SitesService {
  constructor(
    @Inject(SitesRepository) private readonly sites: SitesRepository,
    @Inject(SiteUrlService) private readonly urls: SiteUrlService,
    @Inject(ProjectsService) private readonly projects: ProjectsService,
    @Inject(RolePolicyService) private readonly policy: RolePolicyService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async list(
    projectId: string,
    userId: string,
    query: SiteListQuery,
  ): Promise<Connection<SiteView>> {
    const project = await this.projects.requireAccessible(projectId, userId);
    const cursor = decodeCursor(query.cursor, query.sort, query.order);
    const records = await this.sites.list(project.workspaceId, projectId, query, cursor);
    const hasNextPage = records.length > query.limit;
    const items = records.slice(0, query.limit);
    const lastItem = items.at(-1);
    return {
      items: items.map(toSiteView),
      pageInfo: {
        hasNextPage,
        nextCursor:
          hasNextPage && lastItem !== undefined
            ? encodeCursor(lastItem, query.sort, query.order)
            : null,
      },
    };
  }

  async create(projectId: string, userId: string, input: CreateSiteRequest): Promise<SiteView> {
    const project = await this.projects.requireAccessible(projectId, userId);
    this.policy.assertWrite(this.projects.roleOf(project));
    const normalized = this.urls.normalize(input.baseUrl);
    try {
      return toSiteView(await this.sites.create(project.workspaceId, projectId, input, normalized));
    } catch (error: unknown) {
      if (isUniqueConstraint(error)) {
        throw new DomainError(
          'SITE_ALREADY_EXISTS',
          'Сайт с таким hostname уже добавлен в проект',
          409,
        );
      }
      throw error;
    }
  }

  async get(siteId: string, userId: string): Promise<SiteView> {
    return toSiteView(await this.requireAccessible(siteId, userId));
  }

  async update(siteId: string, userId: string, input: UpdateSiteRequest): Promise<SiteView> {
    const site = await this.requireAccessible(siteId, userId);
    this.policy.assertWrite(this.roleOf(site));
    const normalized = input.baseUrl === undefined ? null : this.urls.normalize(input.baseUrl);
    try {
      return toSiteView(await this.sites.update(siteId, site.workspaceId, input, normalized));
    } catch (error: unknown) {
      if (isUniqueConstraint(error)) {
        throw new DomainError(
          'SITE_ALREADY_EXISTS',
          'Сайт с таким hostname уже добавлен в проект',
          409,
        );
      }
      throw error;
    }
  }

  async getSettings(siteId: string, userId: string): Promise<SiteSettingsView> {
    const site = await this.requireAccessible(siteId, userId);
    if (site.settings === null) {
      throw new DomainError('SITE_SETTINGS_NOT_FOUND', 'Настройки сайта не найдены', 404);
    }
    return toSettingsView(site.settings, site.workspace.timezone);
  }

  async dashboard(siteId: string, userId: string): Promise<SiteDashboard> {
    const site = await this.requireAccessible(siteId, userId);
    if (site.settings === null) {
      throw new DomainError('SITE_SETTINGS_NOT_FOUND', 'Настройки сайта не найдены', 404);
    }
    const state = await this.sites.dashboardRuns(site.workspaceId, site.id);
    return {
      site: {
        id: site.id,
        name: site.name,
        baseUrl: site.baseUrl,
        status: site.status,
      },
      timezone: site.workspace.timezone,
      activeRun: state.activeRun === null ? null : toCrawlRunView(state.activeRun),
      lastRun: state.lastRun === null ? null : toCrawlRunView(state.lastRun),
      lastCompletedRun:
        state.lastCompletedRun === null ? null : toCrawlRunView(state.lastCompletedRun),
      summary: state.summary === null ? null : toSummary(state.summary),
      schedule: {
        status: scheduleStatus(site.settings),
        cron: site.settings.scheduleCron,
        timezone: site.workspace.timezone,
        revision: site.settings.scheduleRevision,
        registeredRevision: site.settings.scheduleRegisteredRevision,
        registeredAt: site.settings.scheduleRegisteredAt?.toISOString() ?? null,
        nextRunAt: site.settings.scheduleNextRunAt?.toISOString() ?? null,
        errorCode: site.settings.scheduleErrorCode,
      },
      futureStages: {
        searchIntegrations: 'STAGE_4',
        indexing: 'STAGE_4',
        rankings: 'STAGE_4',
      },
    };
  }

  async updateSettings(
    siteId: string,
    userId: string,
    input: UpdateSiteSettingsRequest,
  ): Promise<SiteSettingsView> {
    const site = await this.requireAccessible(siteId, userId);
    this.policy.assertWrite(this.roleOf(site));
    if (site.settings === null) {
      throw new DomainError('SITE_SETTINGS_NOT_FOUND', 'Настройки сайта не найдены', 404);
    }
    if (this.config.isProduction && input.respectRobotsTxt === false) {
      throw new DomainError(
        'ROBOTS_TXT_REQUIRED',
        'В production соблюдение robots.txt обязательно',
        400,
      );
    }
    const effectiveCron =
      input.scheduleCron === undefined ? site.settings.scheduleCron : input.scheduleCron;
    let normalizedCron = effectiveCron;
    if (effectiveCron !== null) {
      try {
        normalizedCron = validateCrawlSchedule(effectiveCron, site.workspace.timezone).pattern;
      } catch (error: unknown) {
        if (error instanceof ScheduleValidationError) {
          const message =
            error.code === 'SCHEDULE_INTERVAL_TOO_SHORT'
              ? 'Интервал запуска должен быть не меньше одного часа'
              : error.code === 'SCHEDULE_TIMEZONE_INVALID'
                ? 'Некорректный часовой пояс workspace'
                : 'Некорректное cron-расписание';
          throw new DomainError(error.code, message, 400);
        }
        throw error;
      }
    }
    const normalizedInput: UpdateSiteSettingsRequest =
      input.scheduleCron === undefined ? input : { ...input, scheduleCron: normalizedCron };
    return toSettingsView(
      await this.sites.updateSettings(siteId, site.workspaceId, normalizedInput),
      site.workspace.timezone,
    );
  }

  private async requireAccessible(siteId: string, userId: string) {
    const site = await this.sites.findAccessible(siteId, userId);
    if (site === null) {
      throw new DomainError('RESOURCE_NOT_FOUND', 'Ресурс не найден', 404);
    }
    return site;
  }

  private roleOf(site: Awaited<ReturnType<SitesRepository['findAccessible']>>) {
    const role = site?.workspace.members[0]?.role;
    if (role === undefined) {
      throw new DomainError('RESOURCE_NOT_FOUND', 'Ресурс не найден', 404);
    }
    return role;
  }
}
