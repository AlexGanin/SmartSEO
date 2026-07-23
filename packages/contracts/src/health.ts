import { z } from 'zod';

export const healthDependencyStatusSchema = z.enum(['up', 'down']);

export const liveHealthSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('api'),
  timestamp: z.string().datetime(),
});

export const readinessHealthSchema = z.object({
  status: z.enum(['ready', 'not_ready']),
  service: z.literal('api'),
  timestamp: z.string().datetime(),
  checks: z.object({
    database: healthDependencyStatusSchema,
    redis: healthDependencyStatusSchema,
  }),
});

export type HealthDependencyStatus = z.infer<typeof healthDependencyStatusSchema>;
export type LiveHealth = z.infer<typeof liveHealthSchema>;
export type ReadinessHealth = z.infer<typeof readinessHealthSchema>;
