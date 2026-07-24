import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

interface AuditFixture {
  changedPageId: string;
  currentRunId: string;
}

interface ScheduleFixture {
  scheduleCron: string | null;
  scheduleRevision: number;
}

function runFixture<T>(action: 'seed' | 'settings', siteId: string): T {
  const tsxCli = resolve('packages/database/node_modules/tsx/dist/cli.mjs');
  const fixtureScript = resolve('tests/e2e/stage3-fixture.ts');
  const output = execFileSync(process.execPath, [tsxCli, fixtureScript, action, siteId], {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: process.env,
    windowsHide: true,
  });
  return JSON.parse(output) as T;
}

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
  await page.getByLabel('Название').fill(`Stage 3 E2E ${suffix}`);
  await page.getByLabel('Описание').fill('Controlled audit fixture exposed by the real API');
  await page.getByRole('button', { name: 'Создать проект' }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+$/u);
  await page.getByLabel('Название сайта').fill(`Audit fixture ${suffix}`);
  await page.getByLabel('Адрес сайта').fill(`https://audit-${suffix}.example.test/`);
  await page.getByRole('button', { name: 'Добавить сайт' }).click();
  await expect(page).toHaveURL(/\/sites\/[0-9a-f-]+\/overview$/u);

  const match = /\/sites\/([0-9a-f-]+)\/overview$/u.exec(page.url());
  if (match?.[1] === undefined) {
    throw new Error(`Site id is missing from ${page.url()}`);
  }
  return match[1];
}

test('owner inspects two crawls, persists filters, opens a page and configures schedule', async ({
  page,
}) => {
  const siteId = await loginAndCreateSite(page);
  const fixture = runFixture<AuditFixture>('seed', siteId);

  await page.reload();
  await expect(page.getByText('Текущий технический аудит')).toBeVisible();
  await expect(page.getByText('Известные страницы').locator('..').getByText('3')).toBeVisible();
  await expect(page.getByText('Новые').locator('..').getByText('1')).toBeVisible();
  await expect(page.getByText('Исчезнувшие').locator('..').getByText('1')).toBeVisible();
  await expect(page.getByText('Изменившиеся').locator('..').getByText('1')).toBeVisible();

  await page.getByRole('link', { name: 'Страницы' }).click();
  await expect(page.getByRole('table', { name: 'Известные страницы сайта' })).toBeVisible();
  await page.getByLabel('Поиск по URL').fill('/changed');
  await page.getByRole('button', { name: 'Найти' }).click();
  await expect(page).toHaveURL(/search=%2Fchanged/u);
  await page.reload();
  const changedLink = page.getByRole('link', { name: /\/changed$/u });
  await expect(changedLink).toBeVisible();
  await changedLink.click();
  await expect(page).toHaveURL(new RegExp(`/sites/${siteId}/pages/${fixture.changedPageId}$`, 'u'));
  await expect(page.getByText('Новый title')).toBeVisible();
  await expect(page.getByRole('table', { name: 'История снимков страницы' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Изменился title' })).toBeVisible();

  await page.getByRole('link', { name: 'Сканирования' }).click();
  await expect(page.getByRole('table', { name: 'История сканирований сайта' })).toBeVisible();
  await expect(page.getByText('+1 / −1 / ~1')).toBeVisible();
  await page.goto(`/sites/${siteId}/crawls/${fixture.currentRunId}`);
  await expect(page.getByText('Новая страница')).toBeVisible();
  await expect(page.getByText('Страница исчезла')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Изменился title' })).toBeVisible();

  await page.getByRole('link', { name: 'Настройки' }).click();
  const cron = page.getByLabel('Расписание cron');
  await cron.fill('0 3 * * *');
  await page.getByRole('button', { name: 'Сохранить настройки' }).click();
  await expect(page.getByRole('status')).toContainText('Настройки сохранены');
  await page.reload();
  await expect(page.getByLabel('Расписание cron')).toHaveValue('0 3 * * *');

  await page.getByRole('button', { name: 'Сохранить настройки' }).click();
  await expect(page.getByRole('status')).toContainText('Настройки сохранены');
  const settings = runFixture<ScheduleFixture>('settings', siteId);
  expect(settings.scheduleCron).toBe('0 3 * * *');
  expect(settings.scheduleRevision).toBe(1);
});
