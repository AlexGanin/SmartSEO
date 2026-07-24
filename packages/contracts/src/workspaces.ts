import { z } from 'zod';

import { authWorkspaceViewSchema } from './auth.js';

export const workspaceListResponseSchema = z
  .object({
    items: z.array(authWorkspaceViewSchema),
  })
  .strict();

export type WorkspaceListResponse = z.infer<typeof workspaceListResponseSchema>;
