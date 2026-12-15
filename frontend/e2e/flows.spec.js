import { expect, test } from '@playwright/test';
import { ADMIN, PASSWORD, STUDENT, TECH } from './accounts.mjs';
import { assignRepair, login, notificationTitles, signIn } from './helpers.mjs';

test('rejects a wrong password and lets an administrator in and out', async ({ page }) => {
  await page.goto('/');
  await page.locator('#signin-username').fill(ADMIN);
  await page.locator('#signin-password').fill(`${PASSWORD}-wrong`);
  await page.locator('.signin-submit').click();
  await expect(page.getByRole('alert')).toBeVisible();

  await signIn(page, ADMIN);
  await expect(page.getByRole('heading', { name: /Привет, e2e-admin/ })).toBeVisible();
  await page.getByRole('button', { name: 'Шкафчики' }).first().click();
  await expect(page.getByText('E2E-101').first()).toBeVisible();

  await page.locator('.avatar').click();
  await page.getByRole('button', { name: /Выйти/ }).click();
  await expect(page.locator('#signin-username')).toBeVisible();
});

test('the student sees the locker and its due date, and a locker link opens the repair form', async ({ page }) => {
  await signIn(page, STUDENT);
  await expect(page.getByRole('heading', { name: 'E2E-101' })).toBeVisible();
  await expect(page.getByText('Срок до')).toBeVisible();
  await page.goto('/l/E2E-101');
  await expect(page.locator('textarea[name="description"]')).toBeVisible();
});

test('a repair goes from the student through the administrator and technician back to the student', async ({ page, browser }) => {
  await signIn(page, STUDENT);
  await page.goto('/l/E2E-101');
  await page.locator('textarea[name="description"]').fill('Synthetic broken hinge');
  await page.getByRole('button', { name: 'Отправить заявку' }).click();
  await page.getByRole('button', { name: 'Мои заявки' }).first().click();
  await expect(page.getByText('Synthetic broken hinge').first()).toBeVisible();

  const repairId = await assignRepair(await login(ADMIN), Number(process.env.E2E_TECH_ID));
  expect(repairId).toBeGreaterThan(0);

  const tech = await browser.newPage({ baseURL: page.context()._options.baseURL });
  await signIn(tech, TECH);
  await tech.getByRole('button', { name: 'Начать работу' }).click();
  await tech.getByRole('button', { name: 'Завершить ремонт' }).click();
  await tech.locator('textarea[name="resolution"]').fill('Hinge replaced');
  await tech.getByRole('dialog').getByRole('button', { name: /Завершить|Отправить|Сохранить/ }).last().click();
  await expect(tech.getByText('Hinge replaced')).toBeVisible();
  await tech.close();

  await expect.poll(() => notificationTitles(STUDENT)).toContain('Repair status changed');
});

test('an administrator finds a locker through its QR link and cannot be reached by other roles', async ({ page }) => {
  await signIn(page, ADMIN);
  await page.goto('/l/E2E-102');
  await expect(page.getByText('Найден шкафчик E2E-102')).toBeVisible();

  await page.goto('/');
  await page.evaluate(() => sessionStorage.clear());
  await signIn(page, STUDENT);
  await expect(page.getByRole('button', { name: 'Студенты' })).toHaveCount(0);
});

test('the chosen theme is remembered after a reload', async ({ page }) => {
  await signIn(page, STUDENT);
  await page.locator('.topbar-theme').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
