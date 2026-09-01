import { expect, test, type Page } from '@playwright/test';

const PRACTICE_URL =
  '/app/practice.html?lesson=w1l1&track=fund&ch=w1&title=SPIKE&challenge=drive_forward';

/** The palette flyout — Blockly also creates a separate trashcan flyout. */
const PALETTE = '.blocklyFlyout:not(.blocklyTrashcanFlyout)';

/** Regression guards for the SPIKE practice editor (SPEC-spike-3d-sim §6). */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('cj-spike-ws'))
      .forEach((k) => localStorage.removeItem(k));
  });
});

async function openPractice(page: Page) {
  await page.goto(PRACTICE_URL);
  await page.waitForSelector(`${PALETTE} .blocklyDraggable`, { timeout: 20_000 });
}

test('§6.5 app icon CSS must not squeeze Blockly surfaces', async ({ page }) => {
  await openPractice(page);

  const svg = (await page.locator('.blocklySvg').boundingBox())!;
  const palette = (await page.locator(PALETTE).boundingBox())!;

  // A 24x24 box here means styles/main.css icon sizing leaked into Blockly.
  expect(svg.width).toBeGreaterThan(400);
  expect(svg.height).toBeGreaterThan(240);
  expect(palette.width).toBeGreaterThan(200);
  // Palette must stay narrower than the program canvas.
  expect(palette.width).toBeLessThan(svg.width - 200);
});

test('block drags from palette into the program canvas', async ({ page }) => {
  await openPractice(page);

  // Count every block: a successful drop may also snap into the existing stack.
  const blocks = page.locator('.blocklySvg .blocklyBlockCanvas .blocklyDraggable');
  const before = await blocks.count();

  const svg = (await page.locator('.blocklySvg').boundingBox())!;
  const palette = (await page.locator(PALETTE).boundingBox())!;

  // Blocks below the palette fold still report a bounding box, so pick one whose
  // centre is actually inside the visible palette.
  const candidates = page.locator(`${PALETTE} .blocklyDraggable`);
  let src: { x: number; y: number; width: number; height: number } | null = null;
  for (let i = 0; i < (await candidates.count()); i++) {
    const box = await candidates.nth(i).boundingBox();
    if (!box) continue;
    const cy = box.y + box.height / 2;
    if (cy > palette.y + 8 && cy < palette.y + palette.height - 8) {
      src = box;
      break;
    }
  }
  expect(src, 'no palette block visible').not.toBeNull();

  // Left half of the canvas, clear of the trashcan in the bottom-right corner.
  const targetX = palette.x + palette.width + 100;
  const targetY = svg.y + svg.height - 60;

  await page.mouse.move(src!.x + src!.width / 2, src!.y + src!.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetX, targetY, { steps: 20 });
  await page.mouse.up();

  await expect(blocks).toHaveCount(before + 1);
});

test('motion palette keeps one copy of each block', async ({ page }) => {
  await openPractice(page);

  const blocks = page.locator(`${PALETTE} .blocklyDraggable`);
  await expect(blocks).toHaveCount(5);
  // Straight moves and turns are separate blocks, one each — as in the SPIKE App.
  await expect(blocks.filter({ hasText: '↑ вперёд' })).toHaveCount(1);
  await expect(blocks.filter({ hasText: 'вправо: 100' })).toHaveCount(1);
  await expect(blocks.filter({ hasText: '↓ назад' })).toHaveCount(0);
  await expect(blocks.filter({ hasText: 'влево: -100' })).toHaveCount(0);
});

test('drive block picks two different ports out of A–F', async ({ page }) => {
  await openPractice(page);

  // Blockly nests following blocks inside the parent, so a block's own fields are
  // the ones whose closest block element is the block itself.
  const ports = () =>
    page.evaluate(() => {
      const target = [...document.querySelectorAll('.spike_set_motors')].find(
        (b) => !b.closest('.blocklyFlyout'),
      );
      if (!target) return [];
      return [...target.querySelectorAll('.blocklyDropdownText')]
        .filter((el) => el.closest('.blocklyDraggable') === target)
        .map((t) => t.textContent);
    });

  await expect.poll(ports).toEqual(['A', 'B']);

  // Every port of the hub is offered.
  await page
    .locator('.blocklySvg .blocklyBlockCanvas text')
    .filter({ hasText: /^A$/ })
    .first()
    .click();
  await expect(page.locator('.blocklyMenuItem')).toHaveText(['A', 'B', 'C', 'D', 'E', 'F']);

  // Picking the port that is already driving swaps the pair instead of duplicating it.
  await page.locator('.blocklyMenuItem', { hasText: /^B$/ }).click();
  await expect.poll(ports).toEqual(['B', 'A']);
});

test('motors category offers single-port blocks', async ({ page }) => {
  await openPractice(page);
  await page.locator('.prac-cat', { hasText: 'Моторы' }).click();

  const blocks = page.locator(`${PALETTE} .blocklyDraggable`);
  await expect(blocks).toHaveCount(4);
  await expect(blocks.filter({ hasText: 'запустить' })).toHaveCount(2);
  await expect(blocks.filter({ hasText: 'остановить' })).toHaveCount(1);
  await expect(blocks.filter({ hasText: 'установить скорость' })).toHaveCount(1);
});

test('a driving motor pivots the robot, an attachment motor does not', async ({ page }) => {
  await openPractice(page);
  await page.waitForFunction(() => !!window.__sim);

  const pivot = await page.evaluate(async () => {
    window.__sim!.reset();
    window.__sim!.setDrivePorts('A', 'B');
    const before = window.__sim!.getPose();
    await window.__sim!.runMotor('A', 1, 1, 'rot');
    const after = window.__sim!.getPose();
    return { before, after };
  });

  // One wheel over 17.6 cm around an 11.2 cm track ≈ 90° with the body moving half of it.
  const turn = pivot.after.heading - pivot.before.heading;
  expect(Math.abs(((((turn + 180) % 360) + 360) % 360) - 180 + 90)).toBeLessThan(6);
  expect(
    Math.hypot(pivot.after.x - pivot.before.x, pivot.after.y - pivot.before.y),
  ).toBeGreaterThan(5);

  const attachment = await page.evaluate(async () => {
    window.__sim!.reset();
    window.__sim!.setDrivePorts('A', 'B');
    const before = window.__sim!.getPose();
    await window.__sim!.runMotor('C', 1, 1, 'rot');
    const after = window.__sim!.getPose();
    return { before, after };
  });

  expect(attachment.after.heading).toBeCloseTo(attachment.before.heading, 5);
  expect(attachment.after.x).toBeCloseTo(attachment.before.x, 5);
});

test('one wheel rotation at full steering is half a turn (§5)', async ({ page }) => {
  await openPractice(page);
  await page.waitForFunction(() => !!window.__sim);

  const turns = await page.evaluate(async () => {
    const norm = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
    const probe = async (steering: number, rotations: number) => {
      window.__sim!.reset();
      const before = window.__sim!.getPose();
      await window.__sim!.moveSteer(steering, rotations, 'rot');
      const after = window.__sim!.getPose();
      return Math.round(Math.abs(norm(after.heading - before.heading)));
    };
    return { full: await probe(100, 1), half: await probe(100, 0.5) };
  });

  // The old arrow block turned 90° per rotation, half of the geometry — see world.ts.
  expect(Math.abs(turns.full - 180)).toBeLessThan(6);
  expect(Math.abs(turns.half - 90)).toBeLessThan(6);
});

test('steering dial reads out влево / прямо / вправо (§4.1)', async ({ page }) => {
  await openPractice(page);

  // Open the dial on a workspace copy of the block.
  const svg = (await page.locator('.blocklySvg').boundingBox())!;
  const palette = (await page.locator(PALETTE).boundingBox())!;
  const source = page
    .locator(`${PALETTE} .blocklyDraggable`)
    .filter({ hasText: 'вправо: 100' })
    .first();
  const src = (await source.boundingBox())!;

  await page.mouse.move(src.x + src.width / 2, src.y + src.height / 2);
  await page.mouse.down();
  await page.mouse.move(palette.x + palette.width + 100, svg.y + svg.height - 60, {
    steps: 20,
  });
  await page.mouse.up();

  const field = page
    .locator('.blocklySvg .blocklyBlockCanvas text')
    .filter({ hasText: 'вправо: 100' })
    .first();
  await field.click();

  const dial = page.locator('.blocklyDropDownDiv .cjSteeringDial');
  await expect(dial).toBeVisible();

  const readouts = await page.evaluate(() => {
    const svgEl = document.querySelector('.blocklyDropDownDiv .cjSteeringDial')!;
    const rect = svgEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const r = rect.width / 2 - 14;
    const poke = (x: number, y: number) => {
      const opts = { bubbles: true, cancelable: true, pointerId: 1, clientX: x, clientY: y };
      svgEl.dispatchEvent(new PointerEvent('pointerdown', opts));
      svgEl.dispatchEvent(new PointerEvent('pointerup', opts));
      return document.querySelector('.cjSteeringValue')!.textContent;
    };
    return {
      top: poke(cx, cy - r),
      left: poke(cx - r, cy),
      right: poke(cx + r, cy),
      pivot: poke(cx - r * Math.SQRT1_2, cy - r * Math.SQRT1_2),
    };
  });

  expect(readouts).toEqual({
    top: 'прямо: 0',
    left: 'влево: -100',
    right: 'вправо: 100',
    pivot: 'влево: -50',
  });
});

test('steering ±100 spins in place, 0 drives straight (§5)', async ({ page }) => {
  await openPractice(page);
  await page.waitForFunction(() => !!window.__sim);

  const spin = await page.evaluate(async () => {
    window.__sim!.reset();
    const before = window.__sim!.getPose();
    await window.__sim!.moveSteer(100, 1, 'rot');
    const after = window.__sim!.getPose();
    return { before, after };
  });

  const delta = spin.after.heading - spin.before.heading;
  const normalized = (((delta + 180) % 360) + 360) % 360 - 180;
  // One outer-wheel rotation at ±100 ≈ 180° of yaw (17.6 cm over an 11.2 cm track).
  expect(Math.abs(Math.abs(normalized) - 180)).toBeLessThan(6);
  expect(Math.hypot(spin.after.x - spin.before.x, spin.after.y - spin.before.y)).toBeLessThan(1);

  const straight = await page.evaluate(async () => {
    window.__sim!.reset();
    const before = window.__sim!.getPose();
    await window.__sim!.moveSteer(0, 1, 'rot');
    const after = window.__sim!.getPose();
    return { before, after };
  });

  expect(Math.abs(straight.after.heading - straight.before.heading)).toBeLessThan(1);
  const dist = Math.hypot(
    straight.after.x - straight.before.x,
    straight.after.y - straight.before.y,
  );
  // 1 rotation ≈ 17.6 cm of world travel.
  expect(dist).toBeGreaterThan(16.5);
  expect(dist).toBeLessThan(18.5);
});

test('rail shows only the working categories', async ({ page }) => {
  await openPractice(page);

  await expect(page.locator('.prac-cat span')).toHaveText(['Моторы', 'Движение', 'События']);
  for (const gone of ['Свет', 'Звук', 'Управление', 'Сенсоры', 'Операторы']) {
    await expect(page.locator('.prac-cat', { hasText: gone })).toHaveCount(0);
  }
});

test('curtain hides the palette and gives the room back', async ({ page }) => {
  await openPractice(page);

  const toggle = page.locator('#prac-palette');
  const palette = page.locator(PALETTE);
  await expect(toggle).toHaveAttribute('aria-label', 'Скрыть блоки');
  await expect(palette).toBeVisible();

  const blocks = page.locator('.blocklySvg .blocklyBlockCanvas .blocklyDraggable');
  const before = await blocks.count();

  await toggle.click();
  await expect(palette).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-label', 'Показать блоки');
  // The freed strip belongs to the canvas now, so nothing there deletes blocks.
  await expect(blocks).toHaveCount(before);
  await expect(page.locator('.prac-spike')).toHaveClass(/palette-off/);

  // A category circle brings the blocks back, same as the toggle.
  await page.locator('.prac-cat', { hasText: 'Движение' }).click();
  await expect(palette).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-label', 'Скрыть блоки');
  await expect(page.locator(`${PALETTE} .blocklyDraggable`).first()).toBeVisible();

  await toggle.click();
  await expect(palette).toBeHidden();
  await toggle.click();
  await expect(palette).toBeVisible();
});

test('a motor block reaches the interpreter without an error', async ({ page }) => {
  await openPractice(page);
  await page.locator('.prac-cat', { hasText: 'Моторы' }).click();
  await expect(page.locator(`${PALETTE} .blocklyDraggable`)).toHaveCount(4);

  const svg = (await page.locator('.blocklySvg').boundingBox())!;
  const palette = (await page.locator(PALETTE).boundingBox())!;
  const src = (await page
    .locator(`${PALETTE} .blocklyDraggable`)
    .filter({ hasText: 'запустить' })
    .first()
    .boundingBox())!;

  await page.mouse.move(src.x + src.width / 2, src.y + src.height / 2);
  await page.mouse.down();
  await page.mouse.move(palette.x + palette.width + 90, svg.y + svg.height - 70, { steps: 20 });
  await page.mouse.up();
  await expect(page.locator('.blocklySvg .blocklyBlockCanvas .spike_motor_run')).toHaveCount(1);

  await page.locator('#prac-run').click();
  // A missing bridge in runner.ts would surface here as an interpreter error.
  await expect(page.locator('#prac-status')).not.toHaveText(/Ошибка/, { timeout: 25_000 });
});

test('Play is reachable and runs the program', async ({ page }) => {
  await openPractice(page);

  const playBox = (await page.locator('#prac-run').boundingBox())!;
  const navBox = (await page.locator('.bnav').boundingBox())!;

  // Fixed bottom nav must not cover Play.
  expect(playBox.y + playBox.height).toBeLessThanOrEqual(navBox.y);

  await page.locator('#prac-run').click();
  await expect(page.locator('#prac-status')).toHaveClass(/prac-status ok/, {
    timeout: 25_000,
  });
});

for (const width of [1440, 1280, 1024, 900, 768]) {
  test(`palette, program and robot share the card at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await openPractice(page);
    await page.waitForTimeout(600);

    const editor = (await page.locator('.prac-code-col').boundingBox())!;
    const palette = (await page.locator(PALETTE).boundingBox())!;
    const robot = (await page.locator('.prac-robot').boundingBox())!;
    const play = (await page.locator('#prac-run').boundingBox())!;
    const nav = (await page.locator('.bnav').boundingBox())!;

    // The palette scales with the editor, so the program keeps room to work in.
    expect(palette.width).toBeLessThanOrEqual(editor.width * 0.5);
    expect(editor.width - palette.width).toBeGreaterThan(240);

    // The card clips overflow, so anything wider than the viewport is lost.
    expect(robot.x + robot.width).toBeLessThanOrEqual(width);
    expect(robot.width).toBeGreaterThan(200);
    expect(robot.height).toBeGreaterThan(140);

    // Robot sits beside the program on wide screens and under it on narrow ones.
    if (width >= 1024) expect(robot.x).toBeGreaterThanOrEqual(editor.x + editor.width - 1);
    else expect(robot.y).toBeGreaterThanOrEqual(editor.y + editor.height - 1);

    expect(play.y + play.height).toBeLessThanOrEqual(nav.y);
  });
}

test('one floor square is one wheel rotation, challenge 2 goes around the box', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto(
    '/app/practice.html?lesson=w1l1&track=fund&ch=w1&title=SPIKE&challenge=turn_and_go',
  );
  await page.waitForFunction(() => !!window.__sim);

  const grid = await page.evaluate(() => window.__sim!.gridCm());
  expect(grid).toBeCloseTo(17.6, 5);
  await expect(page.locator('.prac-chip.on')).toHaveText('Вокруг прямоугольника');

  const through = await page.evaluate(async () => {
    window.__sim!.reset();
    await window.__sim!.moveSteer(100, 0.5, 'rot');
    await window.__sim!.move('fwd', 4, 'rot');
    return window.__sim!.getState();
  });
  expect(through.failed).toBe(true);
  expect(through.won).toBe(false);

  const halfway = await page.evaluate(async () => {
    window.__sim!.reset();
    await window.__sim!.move('fwd', 3, 'rot');
    await window.__sim!.moveSteer(100, 0.5, 'rot');
    await window.__sim!.move('fwd', 5, 'rot');
    await window.__sim!.moveSteer(100, 0.5, 'rot');
    await window.__sim!.move('fwd', 3, 'rot');
    return window.__sim!.getState();
  });
  expect(halfway.failed).toBe(false);
  expect(halfway.won).toBe(false);

  const around = await page.evaluate(async () => {
    window.__sim!.reset();
    await window.__sim!.move('fwd', 3, 'rot');
    await window.__sim!.moveSteer(100, 0.5, 'rot');
    await window.__sim!.move('fwd', 5, 'rot');
    await window.__sim!.moveSteer(100, 0.5, 'rot');
    await window.__sim!.move('fwd', 6, 'rot');
    await window.__sim!.moveSteer(100, 0.5, 'rot');
    await window.__sim!.move('fwd', 5, 'rot');
    await window.__sim!.moveSteer(100, 0.5, 'rot');
    await window.__sim!.move('fwd', 3, 'rot');
    return window.__sim!.getState();
  });
  expect(around.failed).toBe(false);
  expect(around.won).toBe(true);
});

test('stars on the path disappear and count as the practice grade', async ({ page }) => {
  await openPractice(page);
  await page.waitForFunction(() => !!window.__sim);
  await expect(page.locator('#prac-star-hud')).toContainText('0/3');

  const one = await page.evaluate(async () => {
    window.__sim!.reset();
    await window.__sim!.move('fwd', 2, 'rot');
    return window.__sim!.getState();
  });
  expect(one.failed).toBe(false);
  expect(one.starsGot).toBe(1);
  await expect(page.locator('#prac-star-hud')).toContainText('1/3');

  const done = await page.evaluate(async () => {
    await window.__sim!.move('fwd', 4, 'rot');
    return window.__sim!.getState();
  });
  expect(done.failed).toBe(false);
  expect(done.won).toBe(true);
  expect(done.starsGot).toBe(3);
  await expect(page.locator('#prac-star-hud')).toContainText('3/3');
});

test('a finished run shows the result cover with retry and next', async ({ page }) => {
  await openPractice(page);
  await page.locator('#prac-run').click();
  await expect(page.locator('#prac-result')).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('#prac-result-title')).toHaveText('Отлично!');
  await expect(page.locator('.prac-star.on')).toHaveCount(3);
  await expect(page.locator('#prac-result-sub')).toHaveText('Собрано 3 из 3');
  await expect(page.locator('#prac-result-next')).toBeVisible();
  await expect(page.locator('.prac-result-end .prac-candy')).toHaveCount(3);

  await page.locator('.prac-candy[title="Повторить задание"]').click();
  await expect(page.locator('#prac-result')).toBeHidden();
});

test('a finished miss on challenge 2 shows the fail cover without a next-level button', async ({ page }) => {
  await page.goto(
    '/app/practice.html?lesson=w1l1&track=fund&ch=w1&title=SPIKE&challenge=turn_and_go',
  );
  await page.waitForSelector(`${PALETTE} .blocklyDraggable`, { timeout: 20_000 });
  await page.locator('#prac-run').click();
  await expect(page.locator('#prac-result.fail')).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('#prac-result-title')).toHaveText('Ещё раз!');
  await expect(page.locator('.prac-star.on')).toHaveCount(1);
  await expect(page.locator('#prac-result-sub')).toHaveText('Собрано 1 из 3');

  await expect(page.locator('#prac-result-next')).toBeHidden();

  await page.locator('.prac-candy[title="Выбор задания"]').click();
  await expect(page.locator('.prac-level')).toHaveCount(3);
  await expect(page.locator('.prac-level[data-n="3"]')).toBeDisabled();
  await page.locator('.prac-level[data-n="3"]').click({ force: true });
  await expect(page.locator('.prac-chip.on')).toHaveText('Вокруг прямоугольника');
});

