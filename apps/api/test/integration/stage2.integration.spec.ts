import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import argon2 from 'argon2';
import { createPrismaClient, type PrismaClientHandle } from '@smart-seo/database';
import request from 'supertest';

import { createApiApplication } from '../../src/bootstrap.js';
import { installTestEnvironment } from '../test-env.js';

const databaseUrl = process.env['TEST_DATABASE_URL'];
const integration = databaseUrl === undefined ? describe.skip : describe;

integration('Stage 2 PostgreSQL API acceptance', () => {
  let app: INestApplication;
  let database: PrismaClientHandle;
  let ownerEmail: string;
  let memberEmail: string;
  let foreignEmail: string;
  let ownerSiteId: string;
  let foreignSiteId: string;
  let ownerWorkspaceId: string;

  async function login(email: string) {
    const agent = request.agent(app.getHttpServer());
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200);
    await agent
      .post('/api/v1/auth/login')
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', String(csrf.body.csrfToken))
      .send({ email, password: 'Stage2-password-12345' })
      .expect(200);
    return agent;
  }

  async function mutationCsrf(agent: ReturnType<typeof request.agent>): Promise<string> {
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200);
    return String(csrf.body.csrfToken);
  }

  async function createIdentity(
    label: string,
    passwordHash: string,
    role: 'OWNER' | 'MEMBER',
    workspaceId?: string,
  ) {
    const suffix = randomUUID();
    const email = `${label}-${suffix}@example.test`;
    const user = await database.prisma.user.create({
      data: { email, passwordHash },
    });
    const workspace =
      workspaceId === undefined
        ? await database.prisma.workspace.create({
            data: { name: `${label} workspace`, slug: `${label}-${suffix}` },
          })
        : await database.prisma.workspace.findUniqueOrThrow({
            where: { id: workspaceId },
          });
    await database.prisma.workspaceMember.create({
      data: { userId: user.id, workspaceId: workspace.id, role },
    });
    return { email, user, workspace };
  }

  async function createSite(label: string, workspaceId: string): Promise<string> {
    const suffix = randomUUID();
    const project = await database.prisma.project.create({
      data: { workspaceId, name: `${label} project` },
    });
    const site = await database.prisma.site.create({
      data: {
        workspaceId,
        projectId: project.id,
        name: `${label} site`,
        baseUrl: `https://${label}-${suffix}.example.test/`,
        normalizedHost: `${label}-${suffix}.example.test`,
        defaultScheme: 'HTTPS',
      },
    });
    await database.prisma.siteSettings.create({
      data: { siteId: site.id, workspaceId },
    });
    return site.id;
  }

  beforeAll(async () => {
    if (databaseUrl === undefined || !new URL(databaseUrl).pathname.includes('test')) {
      throw new Error('TEST_DATABASE_URL must point to a disposable test database');
    }
    installTestEnvironment(databaseUrl);
    database = createPrismaClient({
      databaseUrl,
      applicationName: 'smart-seo-stage2-api-integration',
      queryTimeoutMs: 10_000,
    });
    const passwordHash = await argon2.hash('Stage2-password-12345', {
      type: argon2.argon2id,
    });
    const owner = await createIdentity('stage2-owner', passwordHash, 'OWNER');
    ownerEmail = owner.email;
    ownerWorkspaceId = owner.workspace.id;
    memberEmail = (
      await createIdentity('stage2-member', passwordHash, 'MEMBER', owner.workspace.id)
    ).email;
    const foreign = await createIdentity('stage2-foreign', passwordHash, 'OWNER');
    foreignEmail = foreign.email;
    ownerSiteId = await createSite('stage2-owner', owner.workspace.id);
    foreignSiteId = await createSite('stage2-foreign', foreign.workspace.id);

    app = await createApiApplication({ logger: false });
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await database?.close();
  });

  it('requires authentication and hides cross-tenant crawl/page resources', async () => {
    await request(app.getHttpServer()).get(`/api/v1/sites/${ownerSiteId}/crawl-runs`).expect(401);

    const foreign = await login(foreignEmail);
    await foreign
      .get(`/api/v1/sites/${ownerSiteId}/crawl-runs`)
      .expect(404)
      .expect(({ body }) => {
        expect(body.error.code).toBe('RESOURCE_NOT_FOUND');
      });
    await foreign.get(`/api/v1/sites/${ownerSiteId}/pages`).expect(404);

    const owner = await login(ownerEmail);
    await owner.get(`/api/v1/sites/${foreignSiteId}/crawl-runs`).expect(404);
    await owner.get(`/api/v1/sites/${foreignSiteId}/pages`).expect(404);
  });

  it('creates one durable run, reuses it on duplicate start and enforces write roles', async () => {
    const member = await login(memberEmail);
    const memberCsrf = await mutationCsrf(member);
    await member
      .post(`/api/v1/sites/${ownerSiteId}/crawl-runs`)
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', memberCsrf)
      .expect(403);

    const owner = await login(ownerEmail);
    const csrf = await mutationCsrf(owner);
    const first = await owner
      .post(`/api/v1/sites/${ownerSiteId}/crawl-runs`)
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', csrf)
      .expect(202);
    const duplicate = await owner
      .post(`/api/v1/sites/${ownerSiteId}/crawl-runs`)
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', csrf)
      .expect(202);

    expect(first.body).toEqual({
      crawlRunId: expect.any(String),
      reused: false,
    });
    expect(duplicate.body).toEqual({
      crawlRunId: first.body.crawlRunId,
      reused: true,
    });
    expect(
      await database.prisma.crawlRun.count({
        where: {
          siteId: ownerSiteId,
          status: { in: ['QUEUED', 'RUNNING', 'CANCELLING'] },
        },
      }),
    ).toBe(1);

    const memberCancelCsrf = await mutationCsrf(member);
    await member
      .post(`/api/v1/crawl-runs/${String(first.body.crawlRunId)}/cancel`)
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', memberCancelCsrf)
      .expect(403);
    const cancelled = await owner
      .post(`/api/v1/crawl-runs/${String(first.body.crawlRunId)}/cancel`)
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', csrf)
      .expect(202);
    expect(cancelled.body.status).toBe('CANCELLING');

    await database.prisma.crawlRun.update({
      where: { id: String(first.body.crawlRunId) },
      data: { status: 'CANCELLED', finishedAt: new Date() },
    });
  });

  it('validates pagination and returns stable cursors for runs, pages and snapshots', async () => {
    const owner = await login(ownerEmail);
    await owner.get(`/api/v1/sites/${ownerSiteId}/crawl-runs?limit=0`).expect(400);
    await owner.get(`/api/v1/sites/${ownerSiteId}/pages?limit=101`).expect(400);
    await owner.get(`/api/v1/sites/${ownerSiteId}/pages?cursor=not-a-cursor`).expect(400);

    const runs = await Promise.all(
      [0, 1, 2].map((offset) =>
        database.prisma.crawlRun.create({
          data: {
            workspaceId: ownerWorkspaceId,
            siteId: ownerSiteId,
            status: 'COMPLETED',
            finishedAt: new Date(),
            createdAt: new Date(Date.now() + offset * 1_000),
          },
        }),
      ),
    );
    const pages = await Promise.all(
      [0, 1, 2].map((offset) =>
        database.prisma.page.create({
          data: {
            workspaceId: ownerWorkspaceId,
            siteId: ownerSiteId,
            url: `https://pagination-${offset}.example.test/`,
            normalizedUrl: `https://pagination-${offset}.example.test/`,
            path: '/',
            lastDiscoveredAt: new Date(Date.now() + offset * 1_000),
          },
        }),
      ),
    );
    await Promise.all(
      pages.map((page, index) =>
        database.prisma.pageSnapshot.create({
          data: {
            workspaceId: ownerWorkspaceId,
            siteId: ownerSiteId,
            pageId: page.id,
            crawlRunId: runs[index]?.id as string,
            fetchedUrl: page.url,
            finalUrl: page.url,
            httpStatus: 200,
            contentType: 'text/html',
            crawlDepth: 0,
            discoverySource: 'ROOT',
            robotsAllowed: true,
            isIndexable: true,
          },
        }),
      ),
    );

    const firstPage = await owner.get(`/api/v1/sites/${ownerSiteId}/pages?limit=2`).expect(200);
    expect(firstPage.body.items).toHaveLength(2);
    expect(firstPage.body.pageInfo).toEqual({
      hasNextPage: true,
      nextCursor: expect.any(String),
    });
    const secondPage = await owner
      .get(
        `/api/v1/sites/${ownerSiteId}/pages?limit=2&cursor=${encodeURIComponent(
          String(firstPage.body.pageInfo.nextCursor),
        )}`,
      )
      .expect(200);
    expect(secondPage.body.items.length).toBeGreaterThanOrEqual(1);
    expect(
      new Set(
        [...firstPage.body.items, ...secondPage.body.items].map((page: { id: string }) => page.id),
      ).size,
    ).toBe(firstPage.body.items.length + secondPage.body.items.length);

    const detail = await owner.get(`/api/v1/pages/${pages[0]?.id}`).expect(200);
    expect(detail.body.latestSnapshot).toMatchObject({
      crawlRunId: runs[0]?.id,
      httpStatus: 200,
      isIndexable: true,
    });
    await owner
      .get(`/api/v1/pages/${pages[0]?.id}/snapshots?limit=1`)
      .expect(200)
      .expect(({ body }) => {
        expect(body.items).toHaveLength(1);
      });
  });
});
