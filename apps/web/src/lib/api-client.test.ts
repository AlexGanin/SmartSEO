import { afterEach, describe, expect, it, vi } from 'vitest';

import { ownerAuth } from '@/test/render';

import { api, resetApiMemoryForTests } from './api-client';

describe('api client security defaults', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    resetApiMemoryForTests();
  });

  it('получает CSRF token в память и отправляет его с cookie mutation', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: 'a'.repeat(32) }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: '33333333-3333-4333-8333-333333333333',
            workspaceId: '22222222-2222-4222-8222-222222222222',
            name: 'Проект',
            description: null,
            status: 'ACTIVE',
            createdAt: '2026-07-23T08:00:00+00:00',
            updatedAt: '2026-07-23T08:00:00+00:00',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    await api.createProject('22222222-2222-4222-8222-222222222222', {
      name: 'Проект',
      description: null,
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/v1/auth/csrf',
      expect.objectContaining({ credentials: 'include' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/v1/workspaces/22222222-2222-4222-8222-222222222222/projects',
      expect.objectContaining({
        credentials: 'include',
        headers: expect.objectContaining({ 'X-CSRF-Token': 'a'.repeat(32) }),
        method: 'POST',
      }),
    );
  });

  it('использует NEXT_PUBLIC_API_URL как полный prefix без повторного /api/v1', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', '  http://localhost:3001/api/v1/  ');
    vi.resetModules();
    const { api: configuredApi } = await import('./api-client');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: 'b'.repeat(32) }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: '33333333-3333-4333-8333-333333333333',
            workspaceId: '22222222-2222-4222-8222-222222222222',
            name: 'Проект',
            description: null,
            status: 'ACTIVE',
            createdAt: '2026-07-23T08:00:00+00:00',
            updatedAt: '2026-07-23T08:00:00+00:00',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    await configuredApi.createProject('22222222-2222-4222-8222-222222222222', {
      name: 'Проект',
      description: null,
    });

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://localhost:3001/api/v1/auth/csrf');
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://localhost:3001/api/v1/workspaces/22222222-2222-4222-8222-222222222222/projects',
    );
  });

  it('после refresh получает новый session-bound CSRF token перед повтором mutation', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: 'o'.repeat(32) }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: 'n'.repeat(32) }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: '33333333-3333-4333-8333-333333333333',
            workspaceId: '22222222-2222-4222-8222-222222222222',
            name: 'Проект',
            description: null,
            status: 'ACTIVE',
            createdAt: '2026-07-23T08:00:00+00:00',
            updatedAt: '2026-07-23T08:00:00+00:00',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    await api.createProject('22222222-2222-4222-8222-222222222222', {
      name: 'Проект',
      description: null,
    });

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/auth/csrf',
      '/api/v1/workspaces/22222222-2222-4222-8222-222222222222/projects',
      '/api/v1/auth/refresh',
      '/api/v1/auth/csrf',
      '/api/v1/workspaces/22222222-2222-4222-8222-222222222222/projects',
    ]);
    expect(fetchMock.mock.calls[1]?.[1]).toEqual(
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-CSRF-Token': 'o'.repeat(32) }),
      }),
    );
    expect(fetchMock.mock.calls[4]?.[1]).toEqual(
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-CSRF-Token': 'n'.repeat(32) }),
      }),
    );
  });

  it('после неуспешного refresh получает новый CSRF token перед следующим login', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: 'o'.repeat(32) }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: 'n'.repeat(32) }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(ownerAuth), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.me()).rejects.toMatchObject({ status: 401 });
    await expect(
      api.login({ email: 'owner@example.ru', password: 'correct-password' }),
    ).resolves.toEqual(ownerAuth);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/auth/me',
      '/api/v1/auth/csrf',
      '/api/v1/auth/refresh',
      '/api/v1/auth/csrf',
      '/api/v1/auth/login',
    ]);
    expect(fetchMock.mock.calls[4]?.[1]).toEqual(
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-CSRF-Token': 'n'.repeat(32) }),
      }),
    );
  });

  it('валидирует start и cancel crawl через frozen runtime schemas', async () => {
    const crawlRunId = '55555555-5555-4555-8555-555555555555';
    const siteId = '44444444-4444-4444-8444-444444444444';
    const crawlRun = {
      id: crawlRunId,
      workspaceId: '22222222-2222-4222-8222-222222222222',
      siteId,
      trigger: 'MANUAL',
      status: 'CANCELLING',
      startedAt: '2026-07-24T08:01:00+00:00',
      finishedAt: null,
      discoveredCount: 5,
      queuedCount: 2,
      processedCount: 3,
      successCount: 3,
      errorCount: 0,
      skippedCount: 0,
      limitReached: false,
      errorCode: null,
      errorMessage: null,
      createdAt: '2026-07-24T08:00:00+00:00',
    };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: 'c'.repeat(32) }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ crawlRunId, reused: false }), {
          status: 202,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(crawlRun), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.startCrawl(siteId)).resolves.toEqual({ crawlRunId, reused: false });
    await expect(api.cancelCrawl(crawlRunId)).resolves.toEqual(crawlRun);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/auth/csrf',
      `/api/v1/sites/${siteId}/crawl-runs`,
      `/api/v1/crawl-runs/${crawlRunId}/cancel`,
    ]);
  });
});
