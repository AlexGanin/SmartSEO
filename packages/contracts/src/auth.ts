import { z } from 'zod';

import { isoDateTimeSchema, workspaceRoleSchema, uuidSchema } from './common.js';

export const normalizedEmailSchema = z.string().trim().toLowerCase().max(320).pipe(z.email());

export const loginRequestSchema = z
  .object({
    email: normalizedEmailSchema,
    password: z.string().min(1, 'Введите пароль').max(256),
  })
  .strict();

export const userViewSchema = z
  .object({
    id: uuidSchema,
    email: z.email(),
    name: z.string().nullable(),
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .strict();

export const authWorkspaceViewSchema = z
  .object({
    id: uuidSchema,
    name: z.string(),
    slug: z.string(),
    timezone: z.string(),
    role: workspaceRoleSchema,
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .strict();

export const authViewSchema = z
  .object({
    user: userViewSchema,
    workspaces: z.array(authWorkspaceViewSchema),
  })
  .strict();

export const csrfTokenResponseSchema = z
  .object({
    csrfToken: z.string().min(32).max(512),
  })
  .strict();

export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type UserView = z.infer<typeof userViewSchema>;
export type AuthWorkspaceView = z.infer<typeof authWorkspaceViewSchema>;
export type AuthView = z.infer<typeof authViewSchema>;
export type CsrfTokenResponse = z.infer<typeof csrfTokenResponseSchema>;
