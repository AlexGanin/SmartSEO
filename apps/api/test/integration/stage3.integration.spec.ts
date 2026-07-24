import { randomUUID } from 'node:crypto';

import { pageAuditListQuerySchema } from '@smart-seo/contracts';
import { createPrismaClient, type PrismaClientHandle } from '@smart-seo/database';

import { DatabaseService } from '../../src/database/database.service.js';
import { PagesRepository } from '../../src/pages/pages.repository.js';
import { PagesService } from '../../src/pages/pages.service.js';
import { SitesRepository } from '../../src/sites/sites.repository.js';

const databaseUrl = process.env['TEST_DATABASE_URL'];
const integration = databaseUrl === undefined ? describe.skip : describe;

integration('Stage 3 API PostgreSQL read model', () => {
  let database: PrismaClientHandle;
  let pages: PagesService;
  let sites: SitesRepository;

  async function createTenant(label: string) {
    const suffix = randomUUID();
    const user = await database.prisma.user.create({
      data: {
        email: `${label}-${suffix}@example.test`,
        passwordHash: 'integration-only-not-a-real-login-hash',
      },
    });
    const workspace = await database.prisma.workspace.create({
      data: { name: `${label} workspace`, slug: `${label}-${suffix}` },
    });
    await database.prisma.workspaceMember.create({
      data: { userId: user.id, workspaceId: workspace.id, role: 'OWNER' },
    });
    const project = await database.prisma.project.create({
      data: { workspaceId: workspace.id, name: `${label} project` },
    });
    const site = await database.prisma.site.create({
      data: {
        workspaceId: workspace.id,
        projectId: project.id,
        name: `${label} site`,
        baseUrl: `https://${label}-${suffix}.example.test/`,
        normalizedHost: `${label}-${suffix}.example.test`,
        defaultScheme: 'HTTPS',
      },
    });
    await database.prisma.siteSettings.create({
      data: { siteId: site.id, workspaceId: workspace.id },
    });
    return { user, workspace, site };
  }

  beforeAll(() => {
    if (databaseUrl === undefined || !new URL(databaseUrl).pathname.includes('test')) {
      throw new Error('TEST_DATABASE_URL must point to a disposable test database');
    }
    database = createPrismaClient({
      databaseUrl,
      applicationName: 'smart-seo-stage3-api-integration',
      queryTimeoutMs: 10_000,
    });
    const service = { client: database.prisma } as DatabaseService;
    const repository = new PagesRepository(service);
    pages = new PagesService(repository);
    sites = new SitesRepository(service);
  });

  afterAll(async () => {
    await database?.close();
  });

  it('paginates a filtered stable sort without duplicates', async () => {
    const { user, workspace, site } = await createTenant('page-pagination');
    for (const [index, status] of [200, 200, 404].entries()) {
      const page = await database.prisma.page.create({
        data: {
          workspaceId: workspace.id,
          siteId: site.id,
          url: `${site.baseUrl}page-${index}`,
          normalizedUrl: `${site.baseUrl}page-${index}`,
          path: `/page-${index}`,
        },
      });
      await database.prisma.pageAuditState.create({
        data: {
          pageId: page.id,
          workspaceId: workspace.id,
          siteId: site.id,
          httpStatus: status,
          isIndexable: status === 200,
          lastCheckedAt: new Date(`2026-07-24T10:0${index}:00.000Z`),
        },
      });
    }

    const query = pageAuditListQuerySchema.parse({
      limit: 1,
      sort: 'httpStatus',
      order: 'asc',
      httpStatusGroup: '2xx',
    });
    const first = await pages.list(site.id, user.id, query);
    const second = await pages.list(
      site.id,
      user.id,
      pageAuditListQuerySchema.parse({ ...query, cursor: first.pageInfo.nextCursor }),
    );

    expect(first.items).toHaveLength(1);
    expect(second.items).toHaveLength(1);
    expect(first.items[0]?.id).not.toBe(second.items[0]?.id);
    expect([...first.items, ...second.items].every((item) => item.httpStatus === 200)).toBe(true);
  });

  it('returns the same 404-shaped error for a foreign tenant site', async () => {
    const owner = await createTenant('page-owner');
    const foreign = await createTenant('page-foreign');
    await expect(
      pages.list(owner.site.id, foreign.user.id, pageAuditListQuerySchema.parse({})),
    ).rejects.toMatchObject({ code: 'RESOURCE_NOT_FOUND', status: 404 });
  });

  it('bumps schedule revision only when schedule state changes', async () => {
    const { workspace, site } = await createTenant('schedule-revision');
    const unchanged = await sites.updateSettings(site.id, workspace.id, { maxDepth: 10 });
    const changed = await sites.updateSettings(site.id, workspace.id, {
      scheduleCron: '0 * * * *',
    });
    const repeated = await sites.updateSettings(site.id, workspace.id, {
      scheduleCron: '0 * * * *',
    });

    expect(unchanged.scheduleRevision).toBe(0);
    expect(changed.scheduleRevision).toBe(1);
    expect(repeated.scheduleRevision).toBe(1);
  });
});
