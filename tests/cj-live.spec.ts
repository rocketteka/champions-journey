import { test, expect } from '@playwright/test';

const CJ = process.env.CJ_URL ?? 'http://localhost:5173';
const LMS_API = process.env.API_URL ?? 'http://localhost:3001';
const LMS_WEB = process.env.WEB_URL ?? 'http://localhost:3000';

test.describe('CJ live join UI', () => {
  test('live page redirects unauthenticated users to login', async ({ page }) => {
    await page.goto(`${CJ}/app/live.html`);
    await expect(page).toHaveURL(/login|auth/i);
  });

  test('login page is reachable', async ({ page }) => {
    await page.goto(`${CJ}/pages/login.html`);
    await expect(page.locator('body')).toBeVisible();
  });
});

test.describe('LMS API smoke (optional stack)', () => {
  test('invalid join is not a 500', async ({ request }) => {
    let res;
    try {
      res = await request.post(`${LMS_API}/sessions/join`, {
        data: { code: 'XXXXXX', name: 'Test' },
        failOnStatusCode: false,
        timeout: 3_000,
      });
    } catch {
      test.skip(true, 'LMS API not reachable');
      return;
    }
    if (res.status() === 0 || res.status() >= 502) {
      test.skip(true, 'LMS API not reachable');
      return;
    }
    expect(res.status()).toBeLessThan(500);
    expect([400, 404, 410]).toContain(res.status());
  });

  test('LMS join page renders Champion branding', async ({ page }) => {
    try {
      const res = await page.goto(`${LMS_WEB}/ru/join`, {
        waitUntil: 'domcontentloaded',
        timeout: 8_000,
      });
      if (!res || res.status() >= 500) {
        test.skip(true, 'LMS web not reachable');
        return;
      }
    } catch {
      test.skip(true, 'LMS web not reachable');
      return;
    }
    await expect(page.getByText(/Champion/i).first()).toBeVisible({
      timeout: 10_000,
    });
  });
});
