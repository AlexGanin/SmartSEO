import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('seeded owner completes the Stage 1 journey and logout revokes protected UI', async ({
  page,
}) => {
  const suffix = Date.now().toString(36);
  const projectName = `E2E проект ${suffix}`;
  const siteName = `E2E сайт ${suffix}`;

  await page.goto('/login');
  await page
    .getByLabel('Электронная почта')
    .fill(process.env['PLAYWRIGHT_OWNER_EMAIL'] ?? 'owner-e2e@example.test');
  await page
    .getByLabel('Пароль')
    .fill(process.env['PLAYWRIGHT_OWNER_PASSWORD'] ?? 'Owner-e2e-password-12345');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/dashboard$/u);
  await expect(page.getByRole('heading', { name: /Здравствуйте/u })).toBeVisible();

  const accessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(accessibility.violations).toEqual([]);

  await page.goto('/projects/new');
  await page.getByLabel('Название').fill(projectName);
  await page.getByLabel('Описание').fill('Критический Playwright сценарий Stage 1');
  await page.getByRole('button', { name: 'Создать проект' }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+$/u);
  await expect(page.getByRole('heading', { name: projectName })).toBeVisible();

  await page.getByLabel('Название сайта').fill(siteName);
  await page.getByLabel('Адрес сайта').fill(`https://e2e-${suffix}.example.test/Case/`);
  await page.getByRole('button', { name: 'Добавить сайт' }).click();
  await expect(page).toHaveURL(/\/sites\/[0-9a-f-]+\/overview$/u);
  await expect(page.getByRole('heading', { name: siteName })).toBeVisible();

  await page.getByRole('link', { name: 'Настройки обхода' }).click();
  await expect(page).toHaveURL(/\/sites\/[0-9a-f-]+\/settings$/u);
  await page.getByLabel('Максимум страниц').fill('5432');
  await page.getByRole('button', { name: 'Сохранить настройки' }).click();
  await expect(page.getByRole('status')).toHaveText('Настройки сохранены.');

  await page.reload();
  await expect(page.getByLabel('Максимум страниц')).toHaveValue('5432');
  await expect(page.getByText('Владелец E2E')).toBeVisible();

  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect(page).toHaveURL(/\/login$/u);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/u);
});
