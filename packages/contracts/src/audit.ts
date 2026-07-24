import { z } from 'zod';

import {
  crawlDiscoverySourceSchema,
  crawlRunStatusSchema,
  crawlRunTriggerSchema,
  crawlRunViewSchema,
  indexabilityReasonSchema,
  pageSnapshotViewSchema,
} from './crawler.js';
import {
  connectionSchema,
  cursorSchema,
  isoDateTimeSchema,
  pageInfoSchema,
  siteStatusSchema,
  sortOrderSchema,
  uuidSchema,
} from './common.js';

const nullableIsoDateTimeSchema = isoDateTimeSchema.nullable();
const booleanQuerySchema = z.enum(['true', 'false']).transform((value) => value === 'true');

export const crawlCoverageIssueSchema = z.enum([
  'MAX_PAGES_REACHED',
  'SITEMAP_INCOMPLETE',
  'LINK_EXTRACTION_TRUNCATED',
  'DEPTH_LIMIT_REACHED',
  'FETCH_ERRORS',
]);

export const crawlComparisonStateSchema = z.enum(['NO_BASELINE', 'COMPLETE', 'PARTIAL']);

export const crawlRunChangeCodeSchema = z.enum([
  'ADDED',
  'REMOVED',
  'HTTP_STATUS_CHANGED',
  'REDIRECT_TARGET_CHANGED',
  'INDEXABILITY_CHANGED',
  'TITLE_CHANGED',
  'DESCRIPTION_CHANGED',
  'H1_CHANGED',
  'CANONICAL_CHANGED',
  'ROBOTS_CHANGED',
  'CONTENT_CHANGED',
  'SEO_CHANGED',
]);

export const scheduleStatusSchema = z.enum(['DISABLED', 'PENDING', 'ACTIVE', 'ERROR']);
export const stageAvailabilitySchema = z.literal('STAGE_4');
export const httpStatusGroupSchema = z.enum(['2xx', '3xx', '4xx', '5xx']);

export const crawlRunSummarySchema = z
  .object({
    crawlRunId: uuidSchema,
    baselineCrawlRunId: uuidSchema.nullable(),
    comparisonState: crawlComparisonStateSchema,
    removalsSuppressed: z.boolean(),
    coverageIssues: z.array(crawlCoverageIssueSchema),
    knownPages: z.number().int().nonnegative(),
    indexablePages: z.number().int().nonnegative(),
    http2xx: z.number().int().nonnegative(),
    http3xx: z.number().int().nonnegative(),
    http4xx: z.number().int().nonnegative(),
    http5xx: z.number().int().nonnegative(),
    fetchErrors: z.number().int().nonnegative(),
    noindexPages: z.number().int().nonnegative(),
    robotsBlockedPages: z.number().int().nonnegative(),
    canonicalToOtherPages: z.number().int().nonnegative(),
    addedPages: z.number().int().nonnegative(),
    removedPages: z.number().int().nonnegative(),
    changedPages: z.number().int().nonnegative(),
    createdAt: isoDateTimeSchema,
  })
  .strict();

export const scheduleStateSchema = z
  .object({
    status: scheduleStatusSchema,
    cron: z.string().max(255).nullable(),
    timezone: z.string().max(100),
    revision: z.number().int().nonnegative(),
    registeredRevision: z.number().int().nonnegative().nullable(),
    registeredAt: nullableIsoDateTimeSchema,
    nextRunAt: nullableIsoDateTimeSchema,
    errorCode: z
      .string()
      .regex(/^[A-Z][A-Z0-9_]*$/)
      .max(100)
      .nullable(),
  })
  .strict();

export const siteDashboardSchema = z
  .object({
    site: z
      .object({
        id: uuidSchema,
        name: z.string().max(120),
        baseUrl: z.string().url().max(2_048),
        status: siteStatusSchema,
      })
      .strict(),
    timezone: z.string().max(100),
    activeRun: crawlRunViewSchema.nullable(),
    lastRun: crawlRunViewSchema.nullable(),
    lastCompletedRun: crawlRunViewSchema.nullable(),
    summary: crawlRunSummarySchema.nullable(),
    schedule: scheduleStateSchema,
    futureStages: z
      .object({
        searchIntegrations: stageAvailabilitySchema,
        indexing: stageAvailabilitySchema,
        rankings: stageAvailabilitySchema,
      })
      .strict(),
  })
  .strict();

export const pageAuditListItemSchema = z
  .object({
    id: uuidSchema,
    workspaceId: uuidSchema,
    siteId: uuidSchema,
    url: z.string().url().max(2_048),
    normalizedUrl: z.string().url().max(2_048),
    path: z.string().max(2_048),
    firstDiscoveredAt: isoDateTimeSchema,
    lastDiscoveredAt: isoDateTimeSchema,
    removedAt: nullableIsoDateTimeSchema,
    latestSnapshotId: uuidSchema.nullable(),
    latestCrawlRunId: uuidSchema.nullable(),
    httpStatus: z.number().int().min(100).max(599).nullable(),
    httpStatusGroup: httpStatusGroupSchema.nullable(),
    title: z.string().max(2_000).nullable(),
    isIndexable: z.boolean().nullable(),
    indexabilityReasons: z.array(indexabilityReasonSchema),
    discoverySource: crawlDiscoverySourceSchema.nullable(),
    canonicalUrl: z.string().url().max(2_048).nullable(),
    canonicalToOther: z.boolean(),
    robotsAllowed: z.boolean().nullable(),
    hasNoindex: z.boolean(),
    hasFetchError: z.boolean(),
    fetchErrorCode: z
      .string()
      .regex(/^[A-Z][A-Z0-9_]*$/)
      .max(100)
      .nullable(),
    lastCheckedAt: nullableIsoDateTimeSchema,
  })
  .strict();

export const pageAuditListQuerySchema = z
  .object({
    cursor: cursorSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    search: z.string().trim().min(1).max(512).optional(),
    sort: z
      .enum(['url', 'httpStatus', 'lastCheckedAt', 'firstDiscoveredAt'])
      .default('lastCheckedAt'),
    order: sortOrderSchema.default('desc'),
    httpStatusGroup: httpStatusGroupSchema.optional(),
    httpStatus: z.coerce.number().int().min(100).max(599).optional(),
    isIndexable: booleanQuerySchema.optional(),
    discoverySource: crawlDiscoverySourceSchema.optional(),
    hasError: booleanQuerySchema.optional(),
    hasNoindex: booleanQuerySchema.optional(),
    robotsAllowed: booleanQuerySchema.optional(),
    canonicalToOther: booleanQuerySchema.optional(),
  })
  .strict();

export const pageAuditConnectionSchema = connectionSchema(pageAuditListItemSchema);

export const pageDetailViewSchema = z
  .object({
    page: z
      .object({
        id: uuidSchema,
        workspaceId: uuidSchema,
        siteId: uuidSchema,
        url: z.string().url().max(2_048),
        normalizedUrl: z.string().url().max(2_048),
        path: z.string().max(2_048),
        firstDiscoveredAt: isoDateTimeSchema,
        lastDiscoveredAt: isoDateTimeSchema,
        lastCheckedAt: nullableIsoDateTimeSchema,
        removedAt: nullableIsoDateTimeSchema,
      })
      .strict(),
    latestAttempt: pageSnapshotViewSchema.nullable(),
    latestSuccessful: pageSnapshotViewSchema.nullable(),
    previousSuccessful: pageSnapshotViewSchema.nullable(),
    changeCodes: z.array(crawlRunChangeCodeSchema),
  })
  .strict();

export const pageSnapshotHistoryItemSchema = pageSnapshotViewSchema
  .extend({
    runStatus: crawlRunStatusSchema,
    runTrigger: crawlRunTriggerSchema,
  })
  .strict();

export const pageSnapshotHistoryConnectionSchema = connectionSchema(pageSnapshotHistoryItemSchema);

export const crawlRunHistoryListQuerySchema = z
  .object({
    cursor: cursorSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    sort: z.enum(['createdAt', 'startedAt', 'finishedAt', 'duration']).default('createdAt'),
    order: sortOrderSchema.default('desc'),
    status: crawlRunStatusSchema.optional(),
    trigger: crawlRunTriggerSchema.optional(),
  })
  .strict();

export const crawlRunHistoryItemSchema = crawlRunViewSchema
  .extend({
    durationMs: z.number().int().nonnegative().nullable(),
    comparisonState: crawlComparisonStateSchema.nullable(),
    baselineCrawlRunId: uuidSchema.nullable(),
    removalsSuppressed: z.boolean(),
    addedPages: z.number().int().nonnegative(),
    removedPages: z.number().int().nonnegative(),
    changedPages: z.number().int().nonnegative(),
  })
  .strict();

export const crawlRunHistoryConnectionSchema = connectionSchema(crawlRunHistoryItemSchema);

export const crawlDiagnosticGroupSchema = z
  .object({
    code: z
      .string()
      .regex(/^[A-Z][A-Z0-9_]*$/)
      .max(100),
    count: z.number().int().positive(),
  })
  .strict();

export const crawlRunDetailSchema = z
  .object({
    run: crawlRunViewSchema,
    durationMs: z.number().int().nonnegative().nullable(),
    progressPercent: z.number().min(0).max(100),
    errors: z.array(crawlDiagnosticGroupSchema),
    skips: z.array(crawlDiagnosticGroupSchema),
    summary: crawlRunSummarySchema.nullable(),
    comparisonAvailable: z.boolean(),
    comparisonState: crawlComparisonStateSchema.nullable(),
    baselineCrawlRunId: uuidSchema.nullable(),
  })
  .strict();

export const crawlRunChangesQuerySchema = z
  .object({
    cursor: cursorSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    code: crawlRunChangeCodeSchema.optional(),
  })
  .strict();

export const crawlChangeValueSchema = z.union([
  z.string().max(5_000),
  z.number(),
  z.boolean(),
  z.array(z.string().max(2_000)).max(100),
  z.null(),
]);

export const crawlRunChangeValueSchema = z
  .object({
    code: crawlRunChangeCodeSchema,
    before: crawlChangeValueSchema,
    after: crawlChangeValueSchema,
  })
  .strict();

export const crawlRunChangeViewSchema = z
  .object({
    id: uuidSchema,
    pageId: uuidSchema,
    url: z.string().url().max(2_048),
    codes: z.array(crawlRunChangeCodeSchema).min(1),
    changes: z.array(crawlRunChangeValueSchema),
    beforeSnapshotId: uuidSchema.nullable(),
    afterSnapshotId: uuidSchema.nullable(),
    createdAt: isoDateTimeSchema,
  })
  .strict();

export const crawlRunChangesResponseSchema = z
  .object({
    state: crawlComparisonStateSchema,
    baselineCrawlRunId: uuidSchema.nullable(),
    removalsSuppressed: z.boolean(),
    coverageIssues: z.array(crawlCoverageIssueSchema),
    items: z.array(crawlRunChangeViewSchema),
    pageInfo: pageInfoSchema,
  })
  .strict();

export const crawlScheduleTickJobSchema = z
  .object({
    version: z.literal(1),
    workspaceId: uuidSchema,
    siteId: uuidSchema,
    scheduleRevision: z.number().int().nonnegative(),
  })
  .strict();

export type CrawlCoverageIssue = z.infer<typeof crawlCoverageIssueSchema>;
export type CrawlComparisonState = z.infer<typeof crawlComparisonStateSchema>;
export type CrawlRunChangeCode = z.infer<typeof crawlRunChangeCodeSchema>;
export type ScheduleStatus = z.infer<typeof scheduleStatusSchema>;
export type CrawlRunSummary = z.infer<typeof crawlRunSummarySchema>;
export type ScheduleState = z.infer<typeof scheduleStateSchema>;
export type SiteDashboard = z.infer<typeof siteDashboardSchema>;
export type PageAuditListItem = z.infer<typeof pageAuditListItemSchema>;
export type PageAuditListQuery = z.infer<typeof pageAuditListQuerySchema>;
export type PageAuditConnection = z.infer<typeof pageAuditConnectionSchema>;
export type PageDetailView = z.infer<typeof pageDetailViewSchema>;
export type PageSnapshotHistoryItem = z.infer<typeof pageSnapshotHistoryItemSchema>;
export type PageSnapshotHistoryConnection = z.infer<typeof pageSnapshotHistoryConnectionSchema>;
export type CrawlRunHistoryListQuery = z.infer<typeof crawlRunHistoryListQuerySchema>;
export type CrawlRunHistoryItem = z.infer<typeof crawlRunHistoryItemSchema>;
export type CrawlRunHistoryConnection = z.infer<typeof crawlRunHistoryConnectionSchema>;
export type CrawlRunDetail = z.infer<typeof crawlRunDetailSchema>;
export type CrawlRunChangesQuery = z.infer<typeof crawlRunChangesQuerySchema>;
export type CrawlRunChangeValue = z.infer<typeof crawlRunChangeValueSchema>;
export type CrawlRunChangeView = z.infer<typeof crawlRunChangeViewSchema>;
export type CrawlRunChangesResponse = z.infer<typeof crawlRunChangesResponseSchema>;
export type CrawlScheduleTickJob = z.infer<typeof crawlScheduleTickJobSchema>;
