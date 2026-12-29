import { expect, test, type Page } from '@playwright/test';

const going = /^(I.m going|You.re going)/;

async function dismissConsent(page: Page) {
  const no = page.getByRole('button', { name: 'No thanks' });
  if (await no.isVisible().catch(() => false)) await no.click();
}

async function signIn(page: Page) {
  await page.goto('/sign-in');
  await dismissConsent(page);
  await page.getByLabel('Email address (required)').fill('e2e@example.com');
  await page.getByText('I am 18 years or older').click();
  await page.getByRole('button', { name: 'Send me a code' }).click();
  await page.getByLabel('Enter the 6-digit code 1/6').click();
  await page.keyboard.type('123456', { delay: 50 });
  await expect(page).not.toHaveURL(/sign-in/);
}

test('public pages render without errors or sideways scrolling', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const path of ['/', '/blr', '/blr/events', '/explore', '/map', '/communities', '/privacy']) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.locator('h1').first(), path).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
  }
  expect(errors).toEqual([]);
});

test('signed in, "I\'m going" sticks after a reload', async ({ page }) => {
  await signIn(page);
  await page.goto('/blr/events');
  await page.locator('a[href^="/blr/events/"]:not([href*="/c/"])').first().click();
  const button = page.getByRole('button', { name: going }).first();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByRole('button', { name: going }).first()).toHaveAttribute('aria-pressed', 'true');
});

test('Hindi is served when chosen', async ({ page, context }) => {
  await context.addCookies([{ name: 'irl_lang', value: 'hi', url: 'http://localhost:3100' }]);
  await page.goto('/blr/events');
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(page.locator('h1').first()).toContainText(/[\u0900-\u097F]/);
});
