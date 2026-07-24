import { z } from 'zod';

export const uuidSchema = z.uuid();
export const isoDateTimeSchema = z.iso.datetime({ offset: true });
export const cursorSchema = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[A-Za-z0-9_-]+$/, 'Некорректный cursor');

export const workspaceRoleSchema = z.enum(['OWNER', 'ADMIN', 'MEMBER', 'VIEWER']);
export const projectStatusSchema = z.enum(['ACTIVE', 'PAUSED', 'ARCHIVED']);
export const siteStatusSchema = z.enum(['ACTIVE', 'PAUSED', 'ERROR']);
export const siteDefaultSchemeSchema = z.enum(['HTTP', 'HTTPS']);

export const sortOrderSchema = z.enum(['asc', 'desc']);
export const listQuerySchema = z
  .object({
    cursor: cursorSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    sort: z.enum(['createdAt', 'updatedAt', 'name']).default('createdAt'),
    order: sortOrderSchema.default('desc'),
  })
  .strict();

export const pageInfoSchema = z
  .object({
    hasNextPage: z.boolean(),
    nextCursor: cursorSchema.nullable(),
  })
  .strict();

export function connectionSchema<T extends z.ZodType>(itemSchema: T) {
  return z
    .object({
      items: z.array(itemSchema),
      pageInfo: pageInfoSchema,
    })
    .strict();
}

export const apiErrorSchema = z
  .object({
    error: z
      .object({
        code: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
        message: z.string().min(1),
        details: z.record(z.string(), z.unknown()),
        requestId: uuidSchema,
      })
      .strict(),
  })
  .strict();

export const mutationResultSchema = z.object({ success: z.literal(true) }).strict();

export type ApiError = z.infer<typeof apiErrorSchema>;
export type PageInfo = z.infer<typeof pageInfoSchema>;
export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;
export type ProjectStatus = z.infer<typeof projectStatusSchema>;
export type SiteStatus = z.infer<typeof siteStatusSchema>;
export type SiteDefaultScheme = z.infer<typeof siteDefaultSchemeSchema>;

export interface Connection<T> {
  items: T[];
  pageInfo: PageInfo;
}
