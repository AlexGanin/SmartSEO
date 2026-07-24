import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../../src/app.module.js';
import { configureApiApplication, createApiApplication } from '../../src/bootstrap.js';
import { InfrastructureHealthService } from '../../src/health/infrastructure-health.service.js';
import { installTestEnvironment } from '../test-env.js';

installTestEnvironment();

function expectIsoTimestamp(timestamp: unknown): void {
  if (typeof timestamp !== 'string') {
    throw new Error('Expected an ISO timestamp string');
  }

  expect(new Date(timestamp).toISOString()).toBe(timestamp);
}

async function createAppWithProbes(probes: {
  checkDatabase: () => Promise<void>;
  checkRedis: () => Promise<void>;
}): Promise<INestApplication> {
  const moduleReference = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(InfrastructureHealthService)
    .useValue(probes)
    .compile();
  const app = moduleReference.createNestApplication();
  configureApiApplication(app);
  await app.init();
  return app;
}

describe('API bootstrap and health routes', () => {
  it('boots with the versioned prefix and exposes Swagger', async () => {
    const app = await createApiApplication({ logger: false });

    try {
      await app.init();

      const liveness = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);

      expect(liveness.body).toMatchObject({
        service: 'api',
        status: 'ok',
      });
      expectIsoTimestamp(liveness.body.timestamp);
      await request(app.getHttpServer()).get('/health/live').expect(404);
      await request(app.getHttpServer()).get('/api/docs').expect(200);

      const openApi = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
      expect(openApi.body.paths).toMatchObject({
        '/api/v1/health/live': {
          get: {
            responses: {
              200: expect.any(Object),
            },
          },
        },
        '/api/v1/health/ready': {
          get: {
            responses: {
              200: expect.any(Object),
              503: expect.any(Object),
            },
          },
        },
      });
      expect(Object.keys(openApi.body.components?.schemas ?? {})).not.toHaveLength(0);
      expect(
        openApi.body.paths['/api/v1/auth/login']?.post?.requestBody?.content?.['application/json']
          ?.schema,
      ).toBeDefined();
      expect(
        openApi.body.paths['/api/v1/workspaces/{workspaceId}/projects']?.post?.requestBody
          ?.content?.['application/json']?.schema,
      ).toBeDefined();
      expect(
        openApi.body.paths['/api/v1/projects/{projectId}']?.patch?.requestBody?.content?.[
          'application/json'
        ]?.schema,
      ).toBeDefined();
      expect(
        openApi.body.paths['/api/v1/workspaces/{workspaceId}/projects']?.get?.parameters?.map(
          (parameter: { name?: string }) => parameter.name,
        ),
      ).toEqual(expect.arrayContaining(['cursor', 'limit', 'sort', 'order']));
      expect(openApi.body.paths['/api/v1/workspaces']?.get?.security).toEqual(
        expect.arrayContaining([expect.objectContaining({ smartseo_access: [] })]),
      );
    } finally {
      await app.close();
    }
  });

  it('maps malformed JSON to the stable error envelope with a request ID', async () => {
    const app = await createApiApplication({ logger: false });

    try {
      await app.init();
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('origin', 'http://localhost:3000')
        .set('Content-Type', 'application/json')
        .send('{')
        .expect(400);

      expect(response.headers['x-request-id']).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu,
      );
      expect(response.body).toEqual({
        error: {
          code: 'INVALID_JSON',
          message: 'Некорректный JSON',
          details: {},
          requestId: response.headers['x-request-id'],
        },
      });
      expect(JSON.stringify(response.body)).not.toMatch(
        /Unexpected token|SyntaxError|position\s+\d+/iu,
      );
    } finally {
      await app.close();
    }
  });

  it('reports ready only after both real dependency probes succeed', async () => {
    let databaseChecks = 0;
    let redisChecks = 0;
    const app = await createAppWithProbes({
      async checkDatabase() {
        databaseChecks += 1;
      },
      async checkRedis() {
        redisChecks += 1;
      },
    });

    try {
      const response = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);

      expect(response.body).toMatchObject({
        checks: {
          database: 'up',
          redis: 'up',
        },
        service: 'api',
        status: 'ready',
      });
      expectIsoTimestamp(response.body.timestamp);
      expect(databaseChecks).toBe(1);
      expect(redisChecks).toBe(1);
    } finally {
      await app.close();
    }
  });

  it('returns 503 without leaking dependency errors', async () => {
    const app = await createAppWithProbes({
      async checkDatabase() {
        throw new Error('postgresql://owner:secret@database.internal/smartseo');
      },
      checkRedis() {
        return Promise.resolve();
      },
    });

    try {
      const response = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(503);

      expect(response.body).toMatchObject({
        checks: {
          database: 'down',
          redis: 'up',
        },
        service: 'api',
        status: 'not_ready',
      });
      expectIsoTimestamp(response.body.timestamp);
      expect(JSON.stringify(response.body)).not.toContain('secret');
      expect(JSON.stringify(response.body)).not.toContain('database.internal');
    } finally {
      await app.close();
    }
  });
});
