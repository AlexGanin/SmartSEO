import type { OpenAPIObject } from '@nestjs/swagger';
import {
  apiErrorSchema,
  authViewSchema,
  crawlRunAcceptedSchema,
  crawlRunChangesResponseSchema,
  crawlRunConnectionSchema,
  crawlRunDetailSchema,
  crawlRunHistoryConnectionSchema,
  crawlRunViewSchema,
  createProjectRequestSchema,
  createSiteRequestSchema,
  csrfTokenResponseSchema,
  loginRequestSchema,
  pageAuditConnectionSchema,
  pageConnectionSchema,
  pageDetailViewSchema,
  pageSnapshotConnectionSchema,
  pageSnapshotHistoryConnectionSchema,
  pageSnapshotViewSchema,
  pageViewSchema,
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
} from '@smart-seo/contracts';
import { z, type ZodType } from 'zod';

type SwaggerSchema = NonNullable<NonNullable<OpenAPIObject['components']>['schemas']>[string];

function toOpenApiSchema(schema: ZodType, io: 'input' | 'output'): SwaggerSchema {
  const converted = z.toJSONSchema(schema, { io, target: 'draft-7' });
  Reflect.deleteProperty(converted, '$schema');
  return converted as SwaggerSchema;
}

export const stageOneOpenApiSchemas = {
  ApiError: toOpenApiSchema(apiErrorSchema, 'output'),
  AuthView: toOpenApiSchema(authViewSchema, 'output'),
  CrawlRunAccepted: toOpenApiSchema(crawlRunAcceptedSchema, 'output'),
  CrawlRunChangesResponse: toOpenApiSchema(crawlRunChangesResponseSchema, 'output'),
  CrawlRunConnection: toOpenApiSchema(crawlRunConnectionSchema, 'output'),
  CrawlRunDetail: toOpenApiSchema(crawlRunDetailSchema, 'output'),
  CrawlRunHistoryConnection: toOpenApiSchema(crawlRunHistoryConnectionSchema, 'output'),
  CrawlRunView: toOpenApiSchema(crawlRunViewSchema, 'output'),
  CreateProjectRequest: toOpenApiSchema(createProjectRequestSchema, 'input'),
  CreateSiteRequest: toOpenApiSchema(createSiteRequestSchema, 'input'),
  CsrfTokenResponse: toOpenApiSchema(csrfTokenResponseSchema, 'output'),
  LoginRequest: toOpenApiSchema(loginRequestSchema, 'input'),
  PageAuditConnection: toOpenApiSchema(pageAuditConnectionSchema, 'output'),
  PageConnection: toOpenApiSchema(pageConnectionSchema, 'output'),
  PageDetailView: toOpenApiSchema(pageDetailViewSchema, 'output'),
  PageSnapshotConnection: toOpenApiSchema(pageSnapshotConnectionSchema, 'output'),
  PageSnapshotHistoryConnection: toOpenApiSchema(pageSnapshotHistoryConnectionSchema, 'output'),
  PageSnapshotView: toOpenApiSchema(pageSnapshotViewSchema, 'output'),
  PageView: toOpenApiSchema(pageViewSchema, 'output'),
  ProjectConnection: toOpenApiSchema(projectConnectionSchema, 'output'),
  ProjectView: toOpenApiSchema(projectViewSchema, 'output'),
  SiteConnection: toOpenApiSchema(siteConnectionSchema, 'output'),
  SiteDashboard: toOpenApiSchema(siteDashboardSchema, 'output'),
  SiteSettingsView: toOpenApiSchema(siteSettingsViewSchema, 'output'),
  SiteView: toOpenApiSchema(siteViewSchema, 'output'),
  UpdateProjectRequest: toOpenApiSchema(updateProjectRequestSchema, 'input'),
  UpdateSiteRequest: toOpenApiSchema(updateSiteRequestSchema, 'input'),
  UpdateSiteSettingsRequest: toOpenApiSchema(updateSiteSettingsRequestSchema, 'input'),
  WorkspaceListResponse: toOpenApiSchema(workspaceListResponseSchema, 'output'),
} satisfies Record<string, SwaggerSchema>;

export type StageOneOpenApiSchemaName = keyof typeof stageOneOpenApiSchemas;

export function openApiSchemaRef(name: StageOneOpenApiSchemaName): SwaggerSchema {
  return { $ref: `#/components/schemas/${name}` };
}
