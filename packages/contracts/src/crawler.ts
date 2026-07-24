import { z } from 'zod';

import { connectionSchema, cursorSchema, isoDateTimeSchema, uuidSchema } from './common.js';

export const crawlRunTriggerSchema = z.enum(['MANUAL', 'SCHEDULED', 'API']);
export const crawlRunStatusSchema = z.enum([
  'QUEUED',
  'RUNNING',
  'CANCELLING',
  'CANCELLED',
  'COMPLETED',
  'FAILED',
]);
export const crawlDiscoverySourceSchema = z.enum(['ROOT', 'SITEMAP', 'LINK', 'REDIRECT', 'MANUAL']);
export const pageLinkTypeSchema = z.enum(['INTERNAL', 'EXTERNAL']);
export const indexabilityReasonSchema = z.enum([
  'HTTP_NOT_2XX',
  'ROBOTS_DISALLOWED',
  'META_NOINDEX',
  'X_ROBOTS_NOINDEX',
  'REDIRECTED',
  'CANONICAL_TO_OTHER_URL',
  'UNSUPPORTED_CONTENT_TYPE',
  'FETCH_FAILED',
]);

const nullableIsoDateTimeSchema = isoDateTimeSchema.nullable();
const safeErrorCodeSchema = z
  .string()
  .regex(/^[A-Z][A-Z0-9_]*$/)
  .max(100)
  .nullable();
const safeErrorMessageSchema = z.string().max(1_000).nullable();

export const crawlRunViewSchema = z
  .object({
    id: uuidSchema,
    workspaceId: uuidSchema,
    siteId: uuidSchema,
    trigger: crawlRunTriggerSchema,
    status: crawlRunStatusSchema,
    startedAt: nullableIsoDateTimeSchema,
    finishedAt: nullableIsoDateTimeSchema,
    discoveredCount: z.number().int().nonnegative(),
    queuedCount: z.number().int().nonnegative(),
    processedCount: z.number().int().nonnegative(),
    successCount: z.number().int().nonnegative(),
    errorCount: z.number().int().nonnegative(),
    skippedCount: z.number().int().nonnegative(),
    limitReached: z.boolean(),
    errorCode: safeErrorCodeSchema,
    errorMessage: safeErrorMessageSchema,
    createdAt: isoDateTimeSchema,
  })
  .strict();

export const crawlRunAcceptedSchema = z
  .object({
    crawlRunId: uuidSchema,
    reused: z.boolean(),
  })
  .strict();

export const crawlRunListQuerySchema = z
  .object({
    cursor: cursorSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const crawlRunConnectionSchema = connectionSchema(crawlRunViewSchema);

export const redirectHopSchema = z
  .object({
    status: z.number().int().min(300).max(399),
    url: z.string().url().max(2_048),
  })
  .strict();

export const pageSnapshotViewSchema = z
  .object({
    id: uuidSchema,
    workspaceId: uuidSchema,
    siteId: uuidSchema,
    pageId: uuidSchema,
    crawlRunId: uuidSchema,
    fetchedUrl: z.string().url().max(2_048),
    finalUrl: z.string().url().max(2_048),
    httpStatus: z.number().int().min(100).max(599).nullable(),
    contentType: z.string().max(255).nullable(),
    responseTimeMs: z.number().int().nonnegative().nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
    redirectChain: z.array(redirectHopSchema).max(10),
    title: z.string().max(2_000).nullable(),
    description: z.string().max(5_000).nullable(),
    h1: z.array(z.string().max(2_000)).max(100),
    canonicalUrl: z.string().url().max(2_048).nullable(),
    metaRobots: z.array(z.string().max(255)).max(100),
    xRobotsTag: z.array(z.string().max(255)).max(100),
    language: z.string().max(100).nullable(),
    wordCount: z.number().int().nonnegative().nullable(),
    internalLinksCount: z.number().int().nonnegative(),
    externalLinksCount: z.number().int().nonnegative(),
    crawlDepth: z.number().int().nonnegative(),
    discoverySource: crawlDiscoverySourceSchema,
    robotsAllowed: z.boolean().nullable(),
    isIndexable: z.boolean(),
    indexabilityReasons: z.array(indexabilityReasonSchema),
    contentHash: z.string().length(64).nullable(),
    seoHash: z.string().length(64).nullable(),
    fetchErrorCode: safeErrorCodeSchema,
    fetchErrorMessage: safeErrorMessageSchema,
    createdAt: isoDateTimeSchema,
  })
  .strict();

export const pageViewSchema = z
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
    latestSnapshot: pageSnapshotViewSchema.nullable(),
  })
  .strict();

export const pageListQuerySchema = z
  .object({
    cursor: cursorSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const pageSnapshotListQuerySchema = pageListQuerySchema;
export const pageConnectionSchema = connectionSchema(pageViewSchema);
export const pageSnapshotConnectionSchema = connectionSchema(pageSnapshotViewSchema);

const queuePayloadBaseSchema = z
  .object({
    version: z.literal(1),
    crawlRunId: uuidSchema,
    workspaceId: uuidSchema,
    siteId: uuidSchema,
    requestId: uuidSchema,
    idempotencyKey: z
      .string()
      .min(1)
      .max(255)
      .regex(/^[A-Za-z0-9_-]+$/),
  })
  .strict();

export const crawlOrchestrationJobSchema = queuePayloadBaseSchema;
export const crawlPageJobSchema = queuePayloadBaseSchema
  .extend({
    frontierEntryId: uuidSchema,
  })
  .strict();
export const crawlFinalizationJobSchema = queuePayloadBaseSchema;

export type CrawlRunTrigger = z.infer<typeof crawlRunTriggerSchema>;
export type CrawlRunStatus = z.infer<typeof crawlRunStatusSchema>;
export type CrawlDiscoverySource = z.infer<typeof crawlDiscoverySourceSchema>;
export type PageLinkType = z.infer<typeof pageLinkTypeSchema>;
export type IndexabilityReason = z.infer<typeof indexabilityReasonSchema>;
export type CrawlRunView = z.infer<typeof crawlRunViewSchema>;
export type CrawlRunAccepted = z.infer<typeof crawlRunAcceptedSchema>;
export type CrawlRunListQuery = z.infer<typeof crawlRunListQuerySchema>;
export type PageSnapshotView = z.infer<typeof pageSnapshotViewSchema>;
export type PageView = z.infer<typeof pageViewSchema>;
export type PageListQuery = z.infer<typeof pageListQuerySchema>;
export type PageSnapshotListQuery = z.infer<typeof pageSnapshotListQuerySchema>;
export type CrawlOrchestrationJob = z.infer<typeof crawlOrchestrationJobSchema>;
export type CrawlPageJob = z.infer<typeof crawlPageJobSchema>;
export type CrawlFinalizationJob = z.infer<typeof crawlFinalizationJobSchema>;
