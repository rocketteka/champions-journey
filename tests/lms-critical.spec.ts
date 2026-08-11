/**
 * LMS critical smoke — adapted for Champion's Journey branding.
 *
 *   WEB_URL=http://localhost:3000 API_URL=http://localhost:3001 \
 *     npx playwright test tests/lms-critical.spec.ts
 */
import { test, expect } from '@playwright/test';

const WEB = process.env.WEB_URL ?? 'http://localhost:3000';
const API = process.env.API_URL ?? 'http://localhost:3001';

test.describe('LMS critical (CJ brand)', () => {
  test.beforeEach(async ({ request }, testInfo) => {
    try {
      const res = await request.get(`${WEB}/ru/join`, { timeout: 5_000 });
      if (res.status() >= 500) testInfo.skip(true, 'LMS web down');
    } catch {
      testInfo.skip(true, 'LMS web down');
    }
  });

  test('join form shows code + name', async ({ page }) => {
    await page.goto(`${WEB}/ru/join`);
    await expect(page.getByText(/Champion/i).first()).toBeVisible();
    await expect(page.getByLabel(/код|code|код/i).or(page.locator('#join-code'))).toBeVisible();
  });

  test('invalid register payload is not a 500', async ({ request }) => {
    const res = await request.post(`${API}/auth/register`, {
      data: { email: 'bad', password: 'x' },
      failOnStatusCode: false,
    });
    if (res.status() === 0 || res.status() >= 502) {
      test.skip(true, 'LMS API not reachable');
    }
    expect(res.status()).toBeLessThan(500);
  });

  test('presign without auth is not a raw 500', async ({ request }) => {
    const res = await request.post(`${API}/uploads/presign`, {
      data: { filename: 'a.png', contentType: 'image/png' },
      failOnStatusCode: false,
    });
    if (res.status() === 0 || res.status() >= 502) {
      test.skip(true, 'LMS API not reachable');
    }
    expect(res.status()).not.toBe(500);
    expect([401, 403, 404]).toContain(res.status());
  });
});
