import { expect, test } from '@playwright/test';
import { ADMIN, PASSWORD, STUDENT, TECH } from './accounts.mjs';
import { assignRepair, login, notificationTitles, signIn } from './helpers.mjs';

test('sign-in motion can pause and respects the device preference', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const movements = ['.tail-tip', '.tabby-eye', '.tabby-near-ear', '.tabby-far-ear'].map((selector) => page.locator(selector));
  const clouds = page.locator('.campus-clouds');
  const cloudState = () => clouds.evaluate((node) => getComputedStyle(node, '::before').animationPlayState);
  await page.locator('#signin-username').fill('student');
  await page.getByRole('button', { name: 'Приостановить анимацию' }).click();
  for (const part of movements) await expect(part).toHaveCSS('animation-play-state', 'paused');
  expect(await cloudState()).toBe('paused');
  await page.getByRole('button', { name: 'Возобновить анимацию' }).click();
  for (const part of movements) await expect(part).toHaveCSS('animation-play-state', 'running');
  expect(await cloudState()).toBe('running');
  await expect(page.locator('#signin-username')).toHaveValue('student');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const part of movements) await expect(part).toHaveCSS('animation-name', 'none');
  await expect(clouds).toBeHidden();
  await expect(page.getByRole('button', { name: 'Приостановить анимацию' })).toBeHidden();
});

test('the cat follows the pointer and closes its eye during password entry', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.locator('.splash').waitFor({ state: 'hidden' });
  const iris = page.locator('.tabby-iris');
  const gaze = () => iris.evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).m41);
  const head = page.locator('.tabby-head');
  const turn = () => head.evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).b);
  await page.mouse.move(30, 120);
  await expect.poll(gaze).toBeLessThan(0);
  await page.mouse.move(980, 5);
  await expect.poll(gaze).toBeGreaterThan(0);
  await expect.poll(turn).toBeLessThan(0);
  await page.mouse.move(980, 700);
  await expect.poll(turn).toBeGreaterThan(0);
  await page.locator('#signin-username').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.type('synthetic');
  const eye = page.locator('.tabby-eye');
  await expect(eye).toHaveCSS('animation-name', 'none');
  await expect.poll(() => eye.evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).d)).toBe(0);
  await expect(page.locator('.tabby-paw-left')).toHaveCSS('opacity', '1');
  await expect(page.locator('.tabby-paw-right')).toHaveCSS('opacity', '1');
  await page.locator('#signin-username').focus();
  await expect(eye).toHaveCSS('animation-name', 'tabby-blink');
  await expect(page.locator('.tabby-paws')).toBeHidden();
});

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

test('the student sees the locker and its due date', async ({ page }) => {
  await signIn(page, STUDENT);
  await expect(page.getByRole('heading', { name: 'E2E-101' })).toBeVisible();
  await expect(page.getByText('Срок до')).toBeVisible();
});

test('a repair goes from the student through the administrator and technician back to the student', async ({ page, browser }) => {
  await signIn(page, STUDENT);
  await page.getByRole('button', { name: 'Заполнить заявку' }).first().click();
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

test('a student has no access to administrator screens', async ({ page }) => {
  await signIn(page, STUDENT);
  await expect(page.getByRole('heading', { name: 'E2E-101' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Студенты' })).toHaveCount(0);
});

test('the chosen theme is remembered after a reload', async ({ page }) => {
  await signIn(page, STUDENT);
  await page.locator('.topbar-theme').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
