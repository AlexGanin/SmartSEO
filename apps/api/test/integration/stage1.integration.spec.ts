import { createHmac } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import argon2 from 'argon2';
import { createPrismaClient, type PrismaClientHandle } from '@smart-seo/database';
import request from 'supertest';

import { createApiApplication } from '../../src/bootstrap.js';
import { installTestEnvironment, TEST_SECRETS } from '../test-env.js';

const databaseUrl = process.env['TEST_DATABASE_URL'];
const integration = databaseUrl === undefined ? describe.skip : describe;

integration('Stage 1 PostgreSQL API', () => {
  let app: INestApplication;
  let database: PrismaClientHandle;
  let ownerUserId: string;
  let ownerWorkspaceId: string;
  let foreignWorkspaceId: string;
  let foreignProjectId: string;
  let foreignSiteId: string;

  async function loginAs(email: string, password = 'Owner-password-12345') {
    const agent = request.agent(app.getHttpServer());
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200);
    const login = await agent
      .post('/api/v1/auth/login')
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', String(csrf.body.csrfToken))
      .send({ email, password });
    return { agent, login };
  }

  async function authenticatedCsrf(agent: ReturnType<typeof request.agent>): Promise<string> {
    const response = await agent.get('/api/v1/auth/csrf').expect(200);
    return String(response.body.csrfToken);
  }

  beforeAll(async () => {
    if (databaseUrl === undefined || !new URL(databaseUrl).pathname.includes('test')) {
      throw new Error('TEST_DATABASE_URL must point to a disposable test database');
    }
    installTestEnvironment(databaseUrl);
    database = createPrismaClient({ databaseUrl, applicationName: 'smart-seo-api-integration' });
    await database.prisma.$executeRaw`
      TRUNCATE TABLE
        "page_links",
        "page_snapshots",
        "crawl_frontier",
        "crawl_runs",
        "pages",
        "auth_sessions",
        "site_settings",
        "sites",
        "projects",
        "workspace_members",
        "workspaces",
        "users"
      RESTART IDENTITY CASCADE
    `;

    const passwordHash = await argon2.hash('Owner-password-12345', { type: argon2.argon2id });
    const owner = await database.prisma.user.create({
      data: { email: 'owner@example.test', passwordHash },
    });
    ownerUserId = owner.id;
    const ownerWorkspace = await database.prisma.workspace.create({
      data: { name: 'Owner', slug: 'owner' },
    });
    ownerWorkspaceId = ownerWorkspace.id;
    await database.prisma.workspaceMember.create({
      data: { userId: owner.id, workspaceId: ownerWorkspace.id, role: 'OWNER' },
    });
    const member = await database.prisma.user.create({
      data: { email: 'member@example.test', passwordHash },
    });
    await database.prisma.workspaceMember.create({
      data: { userId: member.id, workspaceId: ownerWorkspace.id, role: 'MEMBER' },
    });
    const admin = await database.prisma.user.create({
      data: { email: 'admin@example.test', passwordHash },
    });
    await database.prisma.workspaceMember.create({
      data: { userId: admin.id, workspaceId: ownerWorkspace.id, role: 'ADMIN' },
    });
    const viewer = await database.prisma.user.create({
      data: { email: 'viewer@example.test', passwordHash },
    });
    await database.prisma.workspaceMember.create({
      data: { userId: viewer.id, workspaceId: ownerWorkspace.id, role: 'VIEWER' },
    });

    const foreign = await database.prisma.user.create({
      data: { email: 'foreign@example.test', passwordHash },
    });
    const foreignWorkspace = await database.prisma.workspace.create({
      data: { name: 'Foreign', slug: 'foreign' },
    });
    foreignWorkspaceId = foreignWorkspace.id;
    await database.prisma.workspaceMember.create({
      data: { userId: foreign.id, workspaceId: foreignWorkspace.id, role: 'OWNER' },
    });
    const foreignProject = await database.prisma.project.create({
      data: { workspaceId: foreignWorkspace.id, name: 'Foreign project' },
    });
    foreignProjectId = foreignProject.id;
    const foreignSite = await database.prisma.site.create({
      data: {
        workspaceId: foreignWorkspace.id,
        projectId: foreignProject.id,
        name: 'Foreign site',
        baseUrl: 'https://foreign.example/',
        normalizedHost: 'foreign.example',
        defaultScheme: 'HTTPS',
      },
    });
    await database.prisma.siteSettings.create({
      data: { siteId: foreignSite.id, workspaceId: foreignWorkspace.id },
    });
    foreignSiteId = foreignSite.id;
  });

  beforeEach(async () => {
    app = await createApiApplication({ logger: false });
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  afterAll(async () => {
    await database?.close();
  });

  it('enforces CSRF, persists login, and atomically creates project, site and settings', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/v1/auth/login')
      .set('origin', 'http://localhost:3000')
      .send({ email: 'owner@example.test', password: 'Owner-password-12345' })
      .expect(403);

    const csrf = await agent.get('/api/v1/auth/csrf').expect(200);
    const csrfToken = csrf.body.csrfToken as string;
    await agent
      .post('/api/v1/auth/login')
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', csrfToken)
      .send({ email: ' OWNER@example.test ', password: 'Owner-password-12345' })
      .expect(200);
    await agent.get('/api/v1/auth/me').expect(200);

    const authenticatedCsrf = await agent.get('/api/v1/auth/csrf').expect(200);
    const mutationToken = authenticatedCsrf.body.csrfToken as string;
    const project = await agent
      .post(`/api/v1/workspaces/${ownerWorkspaceId}/projects`)
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', mutationToken)
      .send({ name: 'Integration project', description: null })
      .expect(201);
    const site = await agent
      .post(`/api/v1/projects/${String(project.body.id)}/sites`)
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', mutationToken)
      .send({ name: 'Example', baseUrl: 'HTTPS://EXAMPLE.COM:443/Case/' })
      .expect(201);
    expect(site.body).toMatchObject({
      baseUrl: 'https://example.com/Case/',
      normalizedHost: 'example.com',
    });
    await agent.get(`/api/v1/sites/${String(site.body.id)}/settings`).expect(200);

    const stored = await database.prisma.site.findUnique({
      where: { id: String(site.body.id) },
      include: { settings: true },
    });
    expect(stored?.settings).not.toBeNull();
  });

  it('uses real Argon2 login and the same safe error for existing and unknown emails', async () => {
    const owner = await database.prisma.user.findUniqueOrThrow({
      where: { id: ownerUserId },
      select: { passwordHash: true },
    });
    expect(owner.passwordHash).toMatch(/^\$argon2id\$/u);
    await expect(argon2.verify(owner.passwordHash, 'Owner-password-12345')).resolves.toBe(true);

    const wrongPassword = await loginAs('owner@example.test', 'definitely-wrong-password');
    const unknownEmail = await loginAs('unknown@example.test', 'definitely-wrong-password');
    expect(wrongPassword.login.status).toBe(401);
    expect(unknownEmail.login.status).toBe(401);
    expect(wrongPassword.login.body.error).toMatchObject({
      code: 'INVALID_CREDENTIALS',
      message: 'Неверный email или пароль',
      details: {},
    });
    expect(unknownEmail.login.body.error).toMatchObject({
      code: 'INVALID_CREDENTIALS',
      message: 'Неверный email или пароль',
      details: {},
    });

    const valid = await loginAs(' OWNER@example.test ');
    expect(valid.login.status).toBe(200);
    expect(valid.login.body.user.email).toBe('owner@example.test');
  });

  it('rejects missing or wrong Origin and missing or wrong CSRF tokens', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200);
    const token = String(csrf.body.csrfToken);

    const missingOrigin = await agent
      .post('/api/v1/auth/login')
      .set('x-csrf-token', token)
      .send({ email: 'owner@example.test', password: 'Owner-password-12345' })
      .expect(403);
    expect(missingOrigin.body.error.code).toBe('ORIGIN_FORBIDDEN');

    const wrongOrigin = await agent
      .post('/api/v1/auth/login')
      .set('origin', 'https://attacker.example')
      .set('x-csrf-token', token)
      .send({ email: 'owner@example.test', password: 'Owner-password-12345' })
      .expect(403);
    expect(wrongOrigin.body.error.code).toBe('ORIGIN_FORBIDDEN');

    const missingCsrf = await agent
      .post('/api/v1/auth/login')
      .set('origin', 'http://localhost:3000')
      .send({ email: 'owner@example.test', password: 'Owner-password-12345' })
      .expect(403);
    expect(missingCsrf.body.error.code).toBe('CSRF_INVALID');

    const wrongCsrf = await agent
      .post('/api/v1/auth/login')
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', 'x'.repeat(64))
      .send({ email: 'owner@example.test', password: 'Owner-password-12345' })
      .expect(403);
    expect(wrongCsrf.body.error.code).toBe('CSRF_INVALID');
    expect(wrongCsrf.headers['x-request-id']).toBe(wrongCsrf.body.error.requestId);
  });

  it('returns validation failures in the stable error envelope with a request ID', async () => {
    const { agent, login } = await loginAs('owner@example.test');
    expect(login.status).toBe(200);

    const invalid = await agent
      .get(`/api/v1/workspaces/${ownerWorkspaceId}/projects?limit=0&unknown=true`)
      .expect(400);
    expect(invalid.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu,
    );
    expect(invalid.body).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Проверьте корректность введённых данных',
        details: { issues: expect.any(Array) },
        requestId: invalid.headers['x-request-id'],
      },
    });
  });

  it('does not reveal projects or sites from another workspace', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200);
    await agent
      .post('/api/v1/auth/login')
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', String(csrf.body.csrfToken))
      .send({ email: 'owner@example.test', password: 'Owner-password-12345' })
      .expect(200);
    const workspaces = await agent.get('/api/v1/workspaces').expect(200);
    expect(
      (workspaces.body.items as { id: string }[]).some((item) => item.id === foreignWorkspaceId),
    ).toBe(false);
    const workspaceList = await agent
      .get(`/api/v1/workspaces/${foreignWorkspaceId}/projects`)
      .expect(404);
    const project = await agent.get(`/api/v1/projects/${foreignProjectId}`).expect(404);
    const site = await agent.get(`/api/v1/sites/${foreignSiteId}`).expect(404);
    const settings = await agent.get(`/api/v1/sites/${foreignSiteId}/settings`).expect(404);
    for (const response of [workspaceList, project, site, settings]) {
      expect(response.body.error).toMatchObject({
        code: 'RESOURCE_NOT_FOUND',
        message: 'Ресурс не найден',
        details: {},
      });
    }
  });

  it('uses opaque stable tuple cursors without duplicate or skipped rows', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200);
    await agent
      .post('/api/v1/auth/login')
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', String(csrf.body.csrfToken))
      .send({ email: 'owner@example.test', password: 'Owner-password-12345' })
      .expect(200);
    const authenticatedCsrf = await agent.get('/api/v1/auth/csrf').expect(200);
    const createdIds: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      const created = await agent
        .post(`/api/v1/workspaces/${ownerWorkspaceId}/projects`)
        .set('origin', 'http://localhost:3000')
        .set('x-csrf-token', String(authenticatedCsrf.body.csrfToken))
        .send({ name: 'Pagination identical' })
        .expect(201);
      createdIds.push(String(created.body.id));
    }

    const seenIds: string[] = [];
    let cursor: string | null = null;
    for (let pageNumber = 0; pageNumber < 10; pageNumber += 1) {
      const suffix =
        cursor === null
          ? '?sort=name&order=asc&limit=2'
          : `?sort=name&order=asc&limit=2&cursor=${encodeURIComponent(cursor)}`;
      const page = await agent
        .get(`/api/v1/workspaces/${ownerWorkspaceId}/projects${suffix}`)
        .expect(200);
      seenIds.push(...(page.body.items as { id: string }[]).map((item) => item.id));
      cursor = page.body.pageInfo.nextCursor as string | null;
      if (cursor === null) {
        break;
      }
    }
    expect(new Set(seenIds).size).toBe(seenIds.length);
    expect(createdIds.every((id) => seenIds.includes(id))).toBe(true);

    const firstPage = await agent
      .get(`/api/v1/workspaces/${ownerWorkspaceId}/projects?sort=name&order=asc&limit=2`)
      .expect(200);
    const firstCursor = String(firstPage.body.pageInfo.nextCursor);
    await agent
      .get(
        `/api/v1/workspaces/${ownerWorkspaceId}/projects?sort=name&order=desc&limit=2&cursor=${encodeURIComponent(firstCursor)}`,
      )
      .expect(400);
    await agent
      .get(
        `/api/v1/workspaces/${ownerWorkspaceId}/projects?sort=name&order=asc&limit=2&cursor=${Buffer.from('{}').toString('base64url')}`,
      )
      .expect(400);
  });

  it.each([
    ['owner@example.test', 'OWNER', 201],
    ['admin@example.test', 'ADMIN', 201],
    ['member@example.test', 'MEMBER', 403],
    ['viewer@example.test', 'VIEWER', 403],
  ] as const)('%s has the Stage 1 %s read/write policy', async (email, role, writeStatus) => {
    const { agent, login } = await loginAs(email);
    expect(login.status).toBe(200);
    await agent.get(`/api/v1/workspaces/${ownerWorkspaceId}/projects`).expect(200);
    const csrf = await authenticatedCsrf(agent);
    const write = await agent
      .post(`/api/v1/workspaces/${ownerWorkspaceId}/projects`)
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', csrf)
      .send({ name: `${role} policy project` })
      .expect(writeStatus);
    if (writeStatus === 403) {
      expect(write.body.error.code).toBe('WORKSPACE_WRITE_FORBIDDEN');
    } else {
      expect(write.body.workspaceId).toBe(ownerWorkspaceId);
    }
  });

  it('enforces the project host uniqueness constraint with a stable API conflict', async () => {
    const { agent, login } = await loginAs('owner@example.test');
    expect(login.status).toBe(200);
    const csrf = await authenticatedCsrf(agent);
    const project = await agent
      .post(`/api/v1/workspaces/${ownerWorkspaceId}/projects`)
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', csrf)
      .send({ name: 'Unique site project' })
      .expect(201);
    const projectId = String(project.body.id);

    const first = await agent
      .post(`/api/v1/projects/${projectId}/sites`)
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', csrf)
      .send({ name: 'First', baseUrl: 'https://UNIQUE.example:443/path' })
      .expect(201);
    const duplicate = await agent
      .post(`/api/v1/projects/${projectId}/sites`)
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', csrf)
      .send({ name: 'Duplicate', baseUrl: 'https://unique.example/other-path' })
      .expect(409);

    expect(duplicate.body.error.code).toBe('SITE_ALREADY_EXISTS');
    expect(
      await database.prisma.site.count({
        where: { projectId, normalizedHost: 'unique.example' },
      }),
    ).toBe(1);
    expect(
      await database.prisma.siteSettings.count({ where: { siteId: String(first.body.id) } }),
    ).toBe(1);
  });

  it('rolls back Site when SiteSettings creation fails inside the transaction', async () => {
    const project = await database.prisma.project.create({
      data: { workspaceId: ownerWorkspaceId, name: 'Atomic rollback project' },
    });
    const { agent, login } = await loginAs('owner@example.test');
    expect(login.status).toBe(200);
    const csrf = await authenticatedCsrf(agent);

    await database.prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION qa_reject_site_settings() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'qa forced SiteSettings failure';
      END;
      $$ LANGUAGE plpgsql
    `);
    await database.prisma.$executeRawUnsafe(`
      CREATE TRIGGER qa_reject_site_settings
      BEFORE INSERT ON site_settings
      FOR EACH ROW EXECUTE FUNCTION qa_reject_site_settings()
    `);

    try {
      await agent
        .post(`/api/v1/projects/${project.id}/sites`)
        .set('origin', 'http://localhost:3000')
        .set('x-csrf-token', csrf)
        .send({ name: 'Must roll back', baseUrl: 'https://rollback.example/' })
        .expect(500);
      expect(
        await database.prisma.site.count({
          where: { projectId: project.id, normalizedHost: 'rollback.example' },
        }),
      ).toBe(0);
    } finally {
      await database.prisma.$executeRawUnsafe(
        'DROP TRIGGER IF EXISTS qa_reject_site_settings ON site_settings',
      );
      await database.prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS qa_reject_site_settings()');
    }
  });

  it('excludes soft-deleted users, workspaces, projects, and sites from normal access', async () => {
    const passwordHash = (
      await database.prisma.user.findUniqueOrThrow({
        where: { id: ownerUserId },
        select: { passwordHash: true },
      })
    ).passwordHash;
    const user = await database.prisma.user.create({
      data: { email: 'soft-delete@example.test', passwordHash },
    });
    const workspace = await database.prisma.workspace.create({
      data: { name: 'Soft delete workspace', slug: 'soft-delete-workspace' },
    });
    await database.prisma.workspaceMember.create({
      data: { userId: user.id, workspaceId: workspace.id, role: 'OWNER' },
    });
    const project = await database.prisma.project.create({
      data: { workspaceId: workspace.id, name: 'Soft delete project' },
    });
    const site = await database.prisma.site.create({
      data: {
        workspaceId: workspace.id,
        projectId: project.id,
        name: 'Soft delete site',
        baseUrl: 'https://soft-delete.example/',
        normalizedHost: 'soft-delete.example',
        defaultScheme: 'HTTPS',
      },
    });
    await database.prisma.siteSettings.create({
      data: { siteId: site.id, workspaceId: workspace.id },
    });
    const { agent, login } = await loginAs('soft-delete@example.test');
    expect(login.status).toBe(200);

    await database.prisma.site.update({
      where: { id: site.id },
      data: { deletedAt: new Date() },
    });
    await agent.get(`/api/v1/sites/${site.id}`).expect(404);
    const sitesWithoutDeleted = await agent.get(`/api/v1/projects/${project.id}/sites`).expect(200);
    expect(sitesWithoutDeleted.body.items).toEqual([]);

    await database.prisma.site.update({ where: { id: site.id }, data: { deletedAt: null } });
    await database.prisma.project.update({
      where: { id: project.id },
      data: { deletedAt: new Date() },
    });
    await agent.get(`/api/v1/projects/${project.id}`).expect(404);
    await agent.get(`/api/v1/sites/${site.id}`).expect(404);

    await database.prisma.project.update({
      where: { id: project.id },
      data: { deletedAt: null },
    });
    await database.prisma.workspace.update({
      where: { id: workspace.id },
      data: { deletedAt: new Date() },
    });
    const workspacesWithoutDeleted = await agent.get('/api/v1/workspaces').expect(200);
    expect(
      (workspacesWithoutDeleted.body.items as { id: string }[]).some(
        (item) => item.id === workspace.id,
      ),
    ).toBe(false);
    await agent.get(`/api/v1/projects/${project.id}`).expect(404);

    await database.prisma.workspace.update({
      where: { id: workspace.id },
      data: { deletedAt: null },
    });
    await database.prisma.user.update({
      where: { id: user.id },
      data: { deletedAt: new Date() },
    });
    await agent.get('/api/v1/auth/me').expect(401);
  });

  it('revokes an active logout session, clears cookie scope, and rejects the old access token', async () => {
    const { agent, login } = await loginAs('owner@example.test');
    expect(login.status).toBe(200);
    const loginCookies = login.headers['set-cookie'];
    if (!Array.isArray(loginCookies)) {
      throw new Error('Expected login cookies');
    }
    const accessCookie = loginCookies.find((cookie) => cookie.startsWith('smartseo_access='));
    const refreshCookie = loginCookies.find((cookie) => cookie.startsWith('smartseo_refresh='));
    if (accessCookie === undefined || refreshCookie === undefined) {
      throw new Error('Expected access and refresh cookies');
    }
    const refreshToken = refreshCookie.split(';', 1)[0]?.split('=', 2)[1];
    if (refreshToken === undefined) {
      throw new Error('Expected refresh token value');
    }
    const expectedHash = createHmac('sha256', TEST_SECRETS.refresh)
      .update(refreshToken)
      .digest('hex');
    const activeSession = await database.prisma.authSession.findUniqueOrThrow({
      where: { tokenHash: expectedHash },
    });
    expect(activeSession.tokenHash).toMatch(/^[0-9a-f]{64}$/u);
    expect(activeSession.tokenHash).toBe(expectedHash);
    expect(activeSession.tokenHash).not.toBe(refreshToken);
    expect(activeSession.tokenHash).not.toContain(refreshToken);

    const csrf = await authenticatedCsrf(agent);
    const logout = await agent
      .post('/api/v1/auth/logout')
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', csrf)
      .expect(204);
    expect(logout.headers['set-cookie']).toEqual(
      expect.arrayContaining([
        expect.stringMatching(
          /^smartseo_access=;.*Path=\/;.*Expires=Thu, 01 Jan 1970 00:00:00 GMT;.*HttpOnly;.*SameSite=Lax/iu,
        ),
        expect.stringMatching(
          /^smartseo_refresh=;.*Path=\/;.*Expires=Thu, 01 Jan 1970 00:00:00 GMT;.*HttpOnly;.*SameSite=Lax/iu,
        ),
      ]),
    );
    await expect(
      database.prisma.authSession.findUniqueOrThrow({
        where: { id: activeSession.id },
        select: { revokedAt: true },
      }),
    ).resolves.toEqual({ revokedAt: expect.any(Date) });
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', accessCookie.split(';', 1)[0] ?? '')
      .expect(401);
  });

  it('rotates refresh tokens and revokes the family when an old token is reused', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200);
    const login = await agent
      .post('/api/v1/auth/login')
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', String(csrf.body.csrfToken))
      .send({ email: 'owner@example.test', password: 'Owner-password-12345' })
      .expect(200);
    const loginCookies = login.headers['set-cookie'];
    if (!Array.isArray(loginCookies)) {
      throw new Error('Expected login cookies');
    }
    const oldRefreshCookie = loginCookies.find((cookie) => cookie.startsWith('smartseo_refresh='));
    if (oldRefreshCookie === undefined) {
      throw new Error('Expected refresh cookie');
    }
    const oldRefreshPair = oldRefreshCookie.split(';', 1)[0];

    const stableCsrf = await request(app.getHttpServer())
      .get('/api/v1/auth/csrf')
      .set('Cookie', oldRefreshPair)
      .expect(200);
    const stableCsrfCookies = stableCsrf.headers['set-cookie'];
    if (!Array.isArray(stableCsrfCookies)) {
      throw new Error('Expected stable CSRF cookie');
    }
    const stableCsrfCookie = stableCsrfCookies.find((cookie) =>
      cookie.startsWith('smartseo_csrf='),
    );
    if (stableCsrfCookie === undefined) {
      throw new Error('Expected stable CSRF cookie');
    }
    const stableCsrfPair = stableCsrfCookie.split(';', 1)[0];

    const rotation = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', String(stableCsrf.body.csrfToken))
      .set('Cookie', [oldRefreshPair, stableCsrfPair])
      .expect(204);
    const rotationCookies = rotation.headers['set-cookie'];
    if (!Array.isArray(rotationCookies)) {
      throw new Error('Expected rotated auth cookies');
    }
    const newRefreshCookie = rotationCookies.find((cookie) =>
      cookie.startsWith('smartseo_refresh='),
    );
    const newAccessCookie = rotationCookies.find((cookie) => cookie.startsWith('smartseo_access='));
    if (newRefreshCookie === undefined || newAccessCookie === undefined) {
      throw new Error('Expected rotated access and refresh cookies');
    }
    const newRefreshPair = newRefreshCookie.split(';', 1)[0];
    const newAccessPair = newAccessCookie.split(';', 1)[0];

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', String(stableCsrf.body.csrfToken))
      .set('Cookie', [newRefreshPair, stableCsrfPair])
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', String(stableCsrf.body.csrfToken))
      .set('Cookie', [oldRefreshPair, stableCsrfPair])
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', newAccessPair)
      .expect(401);

    const logoutCsrf = await request(app.getHttpServer())
      .get('/api/v1/auth/csrf')
      .set('Cookie', newRefreshPair)
      .expect(200);
    const logoutCsrfCookies = logoutCsrf.headers['set-cookie'];
    if (!Array.isArray(logoutCsrfCookies)) {
      throw new Error('Expected logout CSRF cookie');
    }
    const logoutCsrfCookie = logoutCsrfCookies.find((cookie) =>
      cookie.startsWith('smartseo_csrf='),
    );
    if (logoutCsrfCookie === undefined) {
      throw new Error('Expected logout CSRF cookie');
    }
    const logout = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('origin', 'http://localhost:3000')
      .set('x-csrf-token', String(logoutCsrf.body.csrfToken))
      .set('Cookie', [newRefreshPair, logoutCsrfCookie.split(';', 1)[0]])
      .expect(204);
    expect(logout.headers['set-cookie']).toEqual(
      expect.arrayContaining([
        expect.stringContaining('smartseo_access=;'),
        expect.stringContaining('smartseo_refresh=;'),
      ]),
    );
  });
});
