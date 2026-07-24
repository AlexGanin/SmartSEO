import { z } from 'zod';

import {
  connectionSchema,
  isoDateTimeSchema,
  listQuerySchema,
  projectStatusSchema,
  uuidSchema,
} from './common.js';

const projectNameSchema = z.string().trim().min(1, 'Введите название проекта').max(120);
const projectDescriptionSchema = z.string().trim().max(2_000).nullable();

export const projectViewSchema = z
  .object({
    id: uuidSchema,
    workspaceId: uuidSchema,
    name: z.string(),
    description: z.string().nullable(),
    status: projectStatusSchema,
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .strict();

export const projectListQuerySchema = listQuerySchema
  .extend({
    status: projectStatusSchema.optional(),
  })
  .strict();

export const createProjectRequestSchema = z
  .object({
    name: projectNameSchema,
    description: projectDescriptionSchema.optional(),
  })
  .strict();

export const updateProjectRequestSchema = z
  .object({
    name: projectNameSchema.optional(),
    description: projectDescriptionSchema.optional(),
    status: projectStatusSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Укажите хотя бы одно изменение',
  });

export const projectConnectionSchema = connectionSchema(projectViewSchema);

export type ProjectView = z.infer<typeof projectViewSchema>;
export type ProjectListQuery = z.infer<typeof projectListQuerySchema>;
export type CreateProjectRequest = z.infer<typeof createProjectRequestSchema>;
export type UpdateProjectRequest = z.infer<typeof updateProjectRequestSchema>;
