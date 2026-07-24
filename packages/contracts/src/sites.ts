import { z } from 'zod';

import {
  connectionSchema,
  isoDateTimeSchema,
  listQuerySchema,
  siteDefaultSchemeSchema,
  siteStatusSchema,
  uuidSchema,
} from './common.js';

export const defaultIgnoredQueryParams = ['utm_*', 'gclid', 'yclid'] as const;

const siteNameSchema = z.string().trim().min(1, 'Введите название сайта').max(120);
const baseUrlSchema = z.string().trim().min(1, 'Введите адрес сайта').max(2_048);
const stringListSchema = z.array(z.string().trim().min(1).max(512)).max(500);

export const siteViewSchema = z
  .object({
    id: uuidSchema,
    workspaceId: uuidSchema,
    projectId: uuidSchema,
    name: z.string(),
    baseUrl: z.string(),
    normalizedHost: z.string(),
    status: siteStatusSchema,
    defaultScheme: siteDefaultSchemeSchema,
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .strict();

export const siteListQuerySchema = listQuerySchema;

export const createSiteRequestSchema = z
  .object({
    name: siteNameSchema,
    baseUrl: baseUrlSchema,
  })
  .strict();

export const updateSiteRequestSchema = z
  .object({
    name: siteNameSchema.optional(),
    baseUrl: baseUrlSchema.optional(),
    status: siteStatusSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Укажите хотя бы одно изменение',
  });

export const siteSettingsViewSchema = z
  .object({
    siteId: uuidSchema,
    workspaceId: uuidSchema,
    crawlEnabled: z.boolean(),
    scheduleCron: z.string().nullable(),
    maxPages: z.number().int(),
    maxDepth: z.number().int(),
    requestsPerSecond: z.number(),
    concurrency: z.number().int(),
    requestTimeoutMs: z.number().int(),
    respectRobotsTxt: z.boolean(),
    followSubdomains: z.boolean(),
    allowedHosts: z.array(z.string()),
    excludedPathPatterns: z.array(z.string()),
    ignoredQueryParams: z.array(z.string()),
    userAgent: z.string(),
    timezone: z.string().max(100),
    scheduleStatus: z.enum(['DISABLED', 'PENDING', 'ACTIVE', 'ERROR']),
    scheduleRevision: z.number().int().nonnegative(),
    scheduleRegisteredRevision: z.number().int().nonnegative().nullable(),
    scheduleRegisteredAt: isoDateTimeSchema.nullable(),
    scheduleNextRunAt: isoDateTimeSchema.nullable(),
    scheduleErrorCode: z
      .string()
      .regex(/^[A-Z][A-Z0-9_]*$/)
      .max(100)
      .nullable(),
    updatedAt: isoDateTimeSchema,
  })
  .strict();

export const updateSiteSettingsRequestSchema = z
  .object({
    crawlEnabled: z.boolean().optional(),
    scheduleCron: z.string().trim().min(1).max(255).nullable().optional(),
    maxPages: z.number().int().min(1).max(1_000_000).optional(),
    maxDepth: z.number().int().min(0).max(100).optional(),
    requestsPerSecond: z.number().min(0.1).max(100).optional(),
    concurrency: z.number().int().min(1).max(100).optional(),
    requestTimeoutMs: z.number().int().min(1_000).max(120_000).optional(),
    respectRobotsTxt: z.boolean().optional(),
    followSubdomains: z.boolean().optional(),
    allowedHosts: stringListSchema.optional(),
    excludedPathPatterns: stringListSchema.optional(),
    ignoredQueryParams: stringListSchema.optional(),
    userAgent: z.string().trim().min(1).max(255).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Укажите хотя бы одно изменение',
  });

export const siteConnectionSchema = connectionSchema(siteViewSchema);

export type SiteView = z.infer<typeof siteViewSchema>;
export type SiteListQuery = z.infer<typeof siteListQuerySchema>;
export type CreateSiteRequest = z.infer<typeof createSiteRequestSchema>;
export type UpdateSiteRequest = z.infer<typeof updateSiteRequestSchema>;
export type SiteSettingsView = z.infer<typeof siteSettingsViewSchema>;
export type UpdateSiteSettingsRequest = z.infer<typeof updateSiteSettingsRequestSchema>;
