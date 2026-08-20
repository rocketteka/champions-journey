import { expect, test, type Page } from '@playwright/test';

const PRACTICE_URL =
  '/app/practice.html?lesson=w1l1&track=fund&ch=w1&title=SPIKE&challenge=drive_forward';
const PALETTE = '.blocklyFlyout:not(.blocklyTrashcanFlyout)';

/**
 * The proxy is always stubbed here: a real call would spend money and depend on a
 * key being present. What we verify is our own contract with the model's answer.
 */
async function stubAi(page: Page, reply: unknown, status = 200) {
  await page.route('**/api/ai**', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ remaining: 3, limit: 3, used: 0 }),
      });
      return;
    }
    if (status !== 200) {
      await route.fulfill({ status, contentType: 'application/json', body: '{"error":"x"}' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        text: JSON.stringify(reply),
        usage: null,
        model: 'stub',
        remaining: 2,
        limit: 3,
        used: 1,
      }),
    });
  });
}

async function openPractice(page: Page) {
  await page.addInitScript(() => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('cj-spike-ws'))
      .forEach((k) => localStorage.removeItem(k));
  });
  await page.goto(PRACTICE_URL);
  await page.waitForSelector(`${PALETTE} .blocklyDraggable`, { timeout: 20_000 });
}

test('the mentor leads a beginner by the hand', async ({ page }) => {
  await stubAi(page, { say: 'ok' });
  await openPractice(page);
  await page.locator('#prac-ai-open').click();
  await expect(page.locator('.prac-ai-head b')).toHaveText('Наставник');
  await expect(page.locator('.prac-ai-level.on')).toHaveText('с нуля');
  await expect(page.locator('.prac-ai-msg.bot').first()).toHaveText(/кружки|за ручку|Движение/);
  await expect(page.locator('#prac-ai-place')).toBeVisible();
  await page.locator('#prac-ai-next').click();
  await expect(page.locator('.prac-ai-msg.bot')).toHaveCount(2);
});

test('Put blocks drops the challenge program without calling the model', async ({ page }) => {
  await stubAi(page, { say: 'это не должно появиться' });
  await openPractice(page);
  await page.locator('#prac-ai-open').click();
  await page.locator('#prac-ai-place').click();
  await expect(page.locator('.prac-ai-done')).toBeVisible();
  await expect(page.locator('.prac-ai-steps li').last()).toHaveText(/6 оборот/);
  await expect(page.locator('.blocklySvg .blocklyBlockCanvas .spike_move')).toHaveCount(1);
});

test('assistant answers in the panel and speaks the reply', async ({ page }) => {
  await stubAi(page, { say: 'Возьми блок «переместить» и поставь 2 оборота.', highlight: null });
  await openPractice(page);

  await page.locator('#prac-ai-open').click();
  await expect(page.locator('#prac-ai')).toHaveClass(/on/);

  await page.locator('#prac-ai-text').fill('какой блок взять?');
  await page.locator('.prac-ai-send').click();

  await expect(page.locator('.prac-ai-msg.bot').last()).toHaveText(/переместить/);
  await expect(page.locator('.prac-ai-msg.me')).toHaveText('какой блок взять?');
});

test('assistant builds the program it proposes, and only on request', async ({ page }) => {
  await stubAi(page, {
    say: 'Собрал квадрат: едем и поворачиваем.',
    program: [
      { block: 'spike_set_motors', fields: { LEFT: 'A', RIGHT: 'B' } },
      { block: 'spike_speed', fields: { PCT: 50 } },
      { block: 'spike_move', fields: { DIR: 'fwd', AMOUNT: 2, UNIT: 'rot' } },
      { block: 'spike_move_steer', fields: { STEER: 100, AMOUNT: 0.5, UNIT: 'rot' } },
    ],
  });
  await openPractice(page);
  await page.locator('#prac-ai-open').click();

  const canvasBlocks = page.locator('.blocklySvg .blocklyBlockCanvas .blocklyDraggable');
  const before = await canvasBlocks.count();

  await page.locator('#prac-ai-text').fill('собери квадрат');
  await page.locator('.prac-ai-send').click();

  // The steps are shown in words first — nothing touches the canvas yet.
  await expect(page.locator('.prac-ai-steps li')).toHaveCount(4);
  expect(await canvasBlocks.count()).toBe(before);

  await page.locator('.prac-ai-apply').click();
  await expect(page.locator('.prac-ai-done')).toBeVisible();
  // Hat plus the four proposed blocks.
  await expect(canvasBlocks).toHaveCount(5);
  // Scoped to the main svg: the palette has a block canvas of its own.
  await expect(page.locator('.blocklySvg .blocklyBlockCanvas .spike_set_motors')).toHaveCount(1);
  await expect(page.locator('.blocklySvg .blocklyBlockCanvas .spike_move_steer')).toHaveCount(1);
});

test('a made-up block never reaches the canvas', async ({ page }) => {
  await stubAi(page, {
    say: 'Ставлю ультразвук.',
    program: [
      { block: 'spike_wait_for_color', fields: { COLOR: 'red' } },
      { block: 'spike_move', fields: { DIR: 'fwd', AMOUNT: 999, UNIT: 'parsec' } },
    ],
  });
  await openPractice(page);
  await page.locator('#prac-ai-open').click();
  await page.locator('#prac-ai-text').fill('жди красный');
  await page.locator('.prac-ai-send').click();

  // Unknown block dropped, out-of-range values clamped to the block's own limits.
  await expect(page.locator('.prac-ai-steps li')).toHaveCount(1);
  await expect(page.locator('.prac-ai-steps li')).toHaveText('переместить вперёд на 50 оборотов');
});

test('the step recap agrees with the number, like a person would say it', async ({ page }) => {
  await stubAi(page, {
    say: 'Смотри.',
    program: [
      { block: 'spike_move', fields: { DIR: 'fwd', AMOUNT: 1, UNIT: 'rot' } },
      { block: 'spike_move', fields: { DIR: 'fwd', AMOUNT: 2, UNIT: 'rot' } },
      { block: 'spike_move', fields: { DIR: 'fwd', AMOUNT: 0.5, UNIT: 'rot' } },
      { block: 'spike_motor_run', fields: { PORT: 'C', SPIN: 'cw', AMOUNT: 11, UNIT: 'sec' } },
    ],
  });
  await openPractice(page);
  await page.locator('#prac-ai-open').click();
  await page.locator('#prac-ai-text').fill('покажи');
  await page.locator('.prac-ai-send').click();

  await expect(page.locator('.prac-ai-steps li')).toHaveText([
    'переместить вперёд на 1 оборот',
    'переместить вперёд на 2 оборота',
    'переместить вперёд на 0.5 оборота',
    'мотор C запустить по часовой на 11 секунд',
  ]);
});

test('assistant points at the block in the palette', async ({ page }) => {
  await stubAi(page, {
    say: 'Найди в палитре блок с рулём.',
    highlight: 'spike_move_steer',
  });
  await openPractice(page);
  await page.locator('#prac-ai-open').click();
  await page.locator('#prac-ai-text').fill('как повернуть?');
  await page.locator('.prac-ai-send').click();

  const glow = page.locator(`${PALETTE} .cj-ai-point`);
  await expect(glow).toHaveCount(1);
  await expect(glow).toHaveClass(/spike_move_steer/);
});

test('a motors block switches the palette category before pointing', async ({ page }) => {
  await stubAi(page, { say: 'Возьми блок мотора.', highlight: 'spike_motor_run' });
  await openPractice(page);
  await page.locator('#prac-ai-open').click();
  await page.locator('#prac-ai-text').fill('как крутить один мотор?');
  await page.locator('.prac-ai-send').click();

  await expect(page.locator(`${PALETTE} .cj-ai-point`)).toHaveClass(/spike_motor_run/);
  await expect(page.locator('.prac-cat.on span')).toHaveText('Моторы');
});

test('missing key is explained in words a child understands', async ({ page }) => {
  await stubAi(page, null, 503);
  await openPractice(page);
  await page.locator('#prac-ai-open').click();
  await page.locator('#prac-ai-text').fill('привет');
  await page.locator('.prac-ai-send').click();

  await expect(page.locator('.prac-ai-msg.bot').last()).toHaveText(/не подключён/);
});

// The limit here is deliberately not the built-in 6: the panel must show what the
// server counted, not the number it happens to default to. This also catches a
// service worker that caches /api/ai — a cached count never changes.
test('the daily privilege runs out, then the form closes', async ({ page }) => {
  const LIMIT = 4;
  let used = 0;
  await page.route('**/api/ai**', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ remaining: Math.max(0, LIMIT - used), limit: LIMIT, used }),
      });
      return;
    }
    used += 1;
    if (used > LIMIT) {
      await route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'daily_limit', remaining: 0, limit: LIMIT, used: LIMIT }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        text: JSON.stringify({ say: `Подсказка ${used}` }),
        remaining: LIMIT - used,
        limit: LIMIT,
        used,
      }),
    });
  });
  await openPractice(page);
  await page.locator('#prac-ai-open').click();
  await expect(page.locator('#prac-ai-quota')).toHaveText(new RegExp(`сегодня ${LIMIT} из ${LIMIT}`));

  for (let n = 1; n <= LIMIT; n++) {
    await page.locator('#prac-ai-text').fill(`вопрос ${n}`);
    await page.locator('.prac-ai-send').click();
    await expect(page.locator('.prac-ai-msg.bot').last()).toHaveText(`Подсказка ${n}`);
  }

  await expect(page.locator('#prac-ai-quota')).toHaveText(new RegExp(`0 из ${LIMIT}`));
  await expect(page.locator('#prac-ai-text')).toBeDisabled();
  await expect(page.locator('.prac-ai-send')).toBeDisabled();
  await expect(page.locator('#prac-ai-place')).toBeEnabled();
  await expect(page.locator('#prac-ai-pay')).toHaveCount(0);
});

test('assistant docks under the editor instead of covering it', async ({ page }) => {
  await stubAi(page, { say: 'Привет!' });
  await openPractice(page);

  const editorBefore = (await page.locator('.prac-code-col').boundingBox())!;
  await page.locator('#prac-ai-open').click();

  const panel = (await page.locator('#prac-ai').boundingBox())!;
  const editor = (await page.locator('.prac-code-col').boundingBox())!;
  const robot = (await page.locator('.prac-robot').boundingBox())!;
  const palette = (await page.locator(PALETTE).boundingBox())!;
  const play = (await page.locator('#prac-run').boundingBox())!;
  const card = (await page.locator('.prac-spike').boundingBox())!;

  // Full-width strip between the editor and the toolbar (card border is 1.5px).
  expect(Math.abs(panel.x - card.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(panel.width - card.width)).toBeLessThanOrEqual(4);
  expect(panel.y).toBeGreaterThanOrEqual(editor.y + editor.height - 1);
  expect(panel.y).toBeGreaterThanOrEqual(robot.y + robot.height - 1);
  expect(panel.y + panel.height).toBeLessThanOrEqual(play.y);

  // Nothing of the editor, palette or its scrollbar is hidden behind it.
  expect(palette.y + palette.height).toBeLessThanOrEqual(panel.y + 1);
  expect(editor.height).toBeLessThan(editorBefore.height);

  // Closing gives the room straight back.
  await page.locator('.prac-ai-x').click();
  const editorAfter = (await page.locator('.prac-code-col').boundingBox())!;
  expect(editorAfter.height).toBeCloseTo(editorBefore.height, 0);
});

test('docked assistant still fits when the robot is stacked under the code', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 820 });
  await stubAi(page, { say: 'Привет!' });
  await openPractice(page);
  await page.locator('#prac-ai-open').click();

  const panel = (await page.locator('#prac-ai').boundingBox())!;
  const robot = (await page.locator('.prac-robot').boundingBox())!;
  const play = (await page.locator('#prac-run').boundingBox())!;
  const nav = (await page.locator('.bnav').boundingBox())!;

  // Everything keeps its own strip: robot, panel, toolbar, then the page nav.
  expect(panel.y).toBeGreaterThanOrEqual(robot.y + robot.height - 1);
  expect(panel.y + panel.height).toBeLessThanOrEqual(play.y);
  expect(play.y + play.height).toBeLessThanOrEqual(nav.y);
  // The input line must stay reachable, not squeezed away.
  const input = (await page.locator('#prac-ai-text').boundingBox())!;
  expect(input.height).toBeGreaterThan(24);
  expect(input.y + input.height).toBeLessThanOrEqual(panel.y + panel.height + 1);
});
