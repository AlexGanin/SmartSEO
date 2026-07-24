import { expect, test, type Page, type Route } from '@playwright/test';

const runId = '55555555-5555-4555-8555-555555555555';
const pageId = '66666666-6666-4666-8666-666666666666';

async function loginAndCreateSite(page: Page): Promise<string> {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  await page.goto('/login');
  await page
    .getByLabel('Электронная почта')
    .fill(process.env['PLAYWRIGHT_OWNER_EMAIL'] ?? 'owner-e2e@example.test');
  await page
    .getByLabel('Пароль')
    .fill(process.env['PLAYWRIGHT_OWNER_PASSWORD'] ?? 'Owner-e2e-password-12345');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/dashboard$/u);

  await page.goto('/projects/new');
  await page.getByLabel('Название').fill(`Stage 2 E2E ${suffix}`);
  await page.getByLabel('Описание').fill('Network-mocked crawler UI acceptance');
  await page.getByRole('button', { name: 'Создать проект' }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+$/u);
  await page.getByLabel('Название сайта').fill(`Crawler fixture ${suffix}`);
  await page.getByLabel('Адрес сайта').fill(`https://crawler-${suffix}.example.test/`);
  await page.getByRole('button', { name: 'Добавить сайт' }).click();
  await expect(page).toHaveURL(/\/sites\/[0-9a-f-]+\/overview$/u);

  const match = /\/sites\/([0-9a-f-]+)\/overview$/u.exec(page.url());
  if (match?.[1] === undefined) {
    throw new Error(`Site id is missing from ${page.url()}`);
  }
  return match[1];
}

function runView(siteId: string, status: 'RUNNING' | 'CANCELLING' | 'COMPLETED') {
  return {
    id: runId,
    workspaceId: '11111111-1111-4111-8111-111111111111',
    siteId,
    trigger: 'MANUAL',
    status,
    startedAt: '2026-07-24T08:01:00.000Z',
    finishedAt: status === 'COMPLETED' ? '2026-07-24T08:05:00.000Z' : null,
    discoveredCount: 12,
    queuedCount: status === 'RUNNING' ? 4 : 0,
    processedCount: status === 'RUNNING' ? 8 : 12,
    successCount: status === 'RUNNING' ? 7 : 11,
    errorCount: 1,
    skippedCount: 0,
    limitReached: false,
    errorCode: null,
    errorMessage: null,
    createdAt: '2026-07-24T08:00:00.000Z',
  };
}

function historyRunView(siteId: string, status: 'RUNNING' | 'CANCELLING' | 'COMPLETED') {
  return {
    ...runView(siteId, status),
    durationMs: status === 'COMPLETED' ? 240_000 : null,
    comparisonState: null,
    baselineCrawlRunId: null,
    removalsSuppressed: true,
    addedPages: 0,
    removedPages: 0,
    changedPages: 0,
  };
}

function pageView(siteId: string) {
  return {
    id: pageId,
    workspaceId: '11111111-1111-4111-8111-111111111111',
    siteId,
    url: 'https://fixture.example.test/catalog/a-very-long-address',
    normalizedUrl: 'https://fixture.example.test/catalog/a-very-long-address',
    path: '/catalog/a-very-long-address',
    firstDiscoveredAt: '2026-07-24T08:01:00.000Z',
    lastDiscoveredAt: '2026-07-24T08:04:00.000Z',
    removedAt: null,
    latestSnapshotId: null,
    latestCrawlRunId: null,
    httpStatus: null,
    httpStatusGroup: null,
    title: null,
    isIndexable: null,
    indexabilityReasons: [],
    discoverySource: null,
    canonicalUrl: null,
    canonicalToOther: false,
    robotsAllowed: null,
    hasNoindex: false,
    hasFetchError: false,
    fetchErrorCode: null,
    lastCheckedAt: '2026-07-24T08:04:00.000Z',
  };
}

function json(route: Route, body: unknown, status = 200): Promise<void> {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

test('manual crawl UI shows progress, cancellation and completed state after reload', async ({
  page,
}) => {
  const siteId = await loginAndCreateSite(page);
  let state: 'EMPTY' | 'RUNNING' | 'CANCELLING' | 'COMPLETED' = 'EMPTY';

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname === `/api/v1/sites/${siteId}/crawl-runs`) {
      if (request.method() === 'POST') {
        state = 'RUNNING';
        await json(route, { crawlRunId: runId, reused: false }, 202);
        return;
      }
      await json(route, {
        items: state === 'EMPTY' ? [] : [historyRunView(siteId, state)],
        pageInfo: { hasNextPage: false, nextCursor: null },
      });
      return;
    }
    if (pathname === `/api/v1/crawl-runs/${runId}/cancel` && request.method() === 'POST') {
      state = 'CANCELLING';
      await json(route, runView(siteId, state), 202);
      return;
    }
    if (pathname === `/api/v1/sites/${siteId}/pages`) {
      await json(route, {
        items: state === 'COMPLETED' ? [pageView(siteId)] : [],
        pageInfo: { hasNextPage: false, nextCursor: null },
      });
      return;
    }
    await route.continue();
  });

  await page.reload();
  await expect(page.getByText(/Сканирований пока нет/u)).toBeVisible();
  await page.getByRole('button', { name: 'Запустить сканирование' }).click();
  await expect(page.getByText('Выполняется (RUNNING)')).toBeVisible();
  await expect(page.getByLabel('Прогресс сканирования')).toHaveAttribute('value', '8');
  await expect(page.getByRole('button', { name: 'Запустить сканирование' })).toBeDisabled();

  await page.getByRole('button', { name: 'Отменить сканирование' }).click();
  await expect(page.getByText('Отменяется (CANCELLING)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Отмена выполняется…' })).toBeDisabled();

  state = 'COMPLETED';
  await page.reload();
  await expect(page.getByText('Завершено (COMPLETED)')).toBeVisible();
  await expect(
    page.getByRole('link', {
      name: /https:\/\/fixture\.example\.test\/catalog\/a-very-long-address/u,
    }),
  ).toHaveAttribute('title', 'https://fixture.example.test/catalog/a-very-long-address');
});

test('crawler UI exposes loading and API error states with retry controls', async ({ page }) => {
  const siteId = await loginAndCreateSite(page);
  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  await page.route('**/api/v1/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === `/api/v1/sites/${siteId}/crawl-runs`) {
      await gate;
      await json(
        route,
        {
          error: {
            code: 'QUEUE_UNAVAILABLE',
            message: 'Временная ошибка',
            details: {},
            requestId: '77777777-7777-4777-8777-777777777777',
          },
        },
        503,
      );
      return;
    }
    if (pathname === `/api/v1/sites/${siteId}/pages`) {
      await json(
        route,
        {
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message: 'Временная ошибка',
            details: {},
            requestId: '88888888-8888-4888-8888-888888888888',
          },
        },
        503,
      );
      return;
    }
    await route.continue();
  });

  const navigation = page.reload();
  await expect(page.getByText('Загружаем состояние сканирования…')).toBeVisible();
  release();
  await navigation;
  await expect(
    page.getByRole('alert').filter({
      hasText: 'Не удалось загрузить состояние сканирования.',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('alert').filter({
      hasText: 'Не удалось загрузить обнаруженные страницы.',
    }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Повторить' })).toHaveCount(2);
});

test('crawler UI removes mutation controls for a read-only workspace member', async ({ page }) => {
  const siteId = await loginAndCreateSite(page);

  await page.route('**/api/v1/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/v1/auth/me') {
      const original = await route.fetch();
      const body = (await original.json()) as {
        workspaces: Array<{ id: string; role: string }>;
      };
      await json(route, {
        ...body,
        workspaces: body.workspaces.map((workspace) => ({
          ...workspace,
          role: 'MEMBER',
        })),
      });
      return;
    }
    if (pathname === `/api/v1/sites/${siteId}/crawl-runs`) {
      await json(route, {
        items: [historyRunView(siteId, 'RUNNING')],
        pageInfo: { hasNextPage: false, nextCursor: null },
      });
      return;
    }
    if (pathname === `/api/v1/sites/${siteId}/pages`) {
      await json(route, {
        items: [],
        pageInfo: { hasNextPage: false, nextCursor: null },
      });
      return;
    }
    await route.continue();
  });

  await page.reload();
  await expect(page.getByText(/Только владелец или администратор workspace/u)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Запустить сканирование' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Отменить сканирование' })).toHaveCount(0);
});
