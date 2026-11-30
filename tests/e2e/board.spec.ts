import { test, expect } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { createViewport, toScreen } from '../../src/domain/board/viewport';
async function center(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('コマがありません');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
async function at(locator: Locator, expected: { x: number; y: number }) {
  await expect
    .poll(async () => {
      const point = await center(locator);
      return Math.hypot(point.x - expected.x, point.y - expected.y);
    })
    .toBeLessThan(1);
  await expect
    .poll(() =>
      locator.evaluate((element) => {
        const canvas = element
          .closest('.board-stage')
          ?.querySelector<HTMLCanvasElement>('canvas[role="img"]');
        if (!canvas) return 0;
        const piece = element.getBoundingClientRect(),
          rect = canvas.getBoundingClientRect();
        const x = Math.round(
          ((piece.x + piece.width / 2 - rect.x) * canvas.width) / rect.width,
        );
        const y = Math.round(
          ((piece.y + piece.height / 2 - rect.y) * canvas.height) / rect.height,
        );
        return canvas.getContext('2d')!.getImageData(x, y, 1, 1).data[3];
      }),
    )
    .toBeGreaterThan(0);
}
async function pointer(
  pad: Locator,
  type: string,
  point: { x: number; y: number },
  extra: Record<string, string | number> = {},
) {
  await pad.dispatchEvent(type, {
    pointerType: 'touch',
    pointerId: 7,
    button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    pressure: 0.5,
    width: 10,
    height: 10,
    clientX: point.x,
    clientY: point.y,
    ...extra,
  });
}
test.beforeEach(async ({ page }) => {
  await page.goto('./#board');
  await expect(
    page.getByRole('button', { name: 'あお 2ばん', exact: true }),
  ).toBeVisible();
});
test('優先度Aの人数制と初期配置を切り替える', async ({ page }, info) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.setViewportSize({ width: 1200, height: 800 });
  for (const [id, count, caption] of [
    ['F8', 17, '68 × 50m'],
    ['F7', 15, '55 × 40m'],
    ['F6', 13, '45 × 30m'],
    ['F5S', 11, '35 × 25m'],
    ['F5', 11, '40 × 20m'],
  ] as const) {
    await page.getByRole('combobox', { name: '人数制' }).selectOption(id);
    await expect(page.locator('.board-piece-target')).toHaveCount(count);
    await expect(page.locator('.board-caption')).toContainText(caption);
    await page.screenshot({
      path: info.outputPath(id + '.png'),
      fullPage: true,
    });
  }
  await expect(
    page.getByText('フットサルには オフサイドが ないよ', { exact: true }),
  ).toBeVisible();
});
test('マウスで移動し、ページを往復しても配置が残る', async ({ page }) => {
  const piece = page.getByRole('button', { name: 'あお 2ばん', exact: true });
  const start = await center(piece),
    end = { x: start.x + 50, y: start.y + 25 };
  await page.mouse.move(start.x + 4, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x + 4, end.y, { steps: 10 });
  await page.mouse.up();
  await at(piece, end);
  await page.getByRole('link', { name: '最初の画面に戻る' }).click();
  await page.getByRole('link', { name: 'ボードを開く' }).click();
  await at(piece, end);
});
for (const kind of ['touch', 'pen'])
  test(kind + 'でボールと相手の選手を動かせる', async ({ page }) => {
    const pad = page.getByRole('img', {
      name: '選手とボールを動かせるサッカーボード',
    });
    for (const label of ['ボール', 'あか 2ばん']) {
      const piece = page.getByRole('button', { name: label, exact: true });
      const start = await center(piece),
        end = { x: start.x - 35, y: start.y + 25 };
      await pointer(pad, 'pointerdown', start, { pointerType: kind });
      await pointer(pad, 'pointermove', end, { pointerType: kind });
      await pointer(pad, 'pointerup', end, { pointerType: kind });
      await at(piece, end);
    }
  });
test('画面を回転してもメートル座標が変わらない', async ({ page }, info) => {
  const pad = page.getByRole('img', {
    name: '選手とボールを動かせるサッカーボード',
  });
  const piece = page.getByRole('button', { name: 'あお 2ばん', exact: true });
  const rect = await pad.boundingBox();
  if (!rect) throw new Error('ボードがありません');
  const world = { x: 18, y: 18 },
    view = createViewport(rect.width, rect.height, 68, 50),
    target = toScreen(world, view);
  const start = await center(piece);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(rect.x + target.x, rect.y + target.y);
  await page.mouse.up();
  for (const [width, height] of [
    [360, 800],
    [1000, 600],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('.board-stage')).toHaveAttribute(
      'data-rotation',
      width < height ? 'portrait' : 'landscape',
    );
    const bounds = await pad.boundingBox();
    if (!bounds) throw new Error('ボードがありません');
    const projected = toScreen(
      world,
      createViewport(bounds.width, bounds.height, 68, 50),
    );
    await at(piece, { x: bounds.x + projected.x, y: bounds.y + projected.y });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath('board-' + width + '.png'),
      fullPage: true,
    });
  }
});
test('キャンセル・2本指では途中のドラッグを確定しない', async ({ page }) => {
  const pad = page.getByRole('img', {
    name: '選手とボールを動かせるサッカーボード',
  });
  const piece = page.getByRole('button', { name: 'あお 2ばん', exact: true });
  const start = await center(piece),
    moved = { x: start.x + 40, y: start.y };
  await pointer(pad, 'pointerdown', start);
  await pointer(pad, 'pointermove', moved);
  await pointer(pad, 'pointercancel', moved);
  await at(piece, start);
  await pointer(pad, 'pointerdown', start);
  await pointer(pad, 'pointermove', moved);
  await pointer(pad, 'pointerdown', moved, { pointerId: 8 });
  await pointer(pad, 'pointerup', moved, { pointerId: 8 });
  await pointer(pad, 'pointerup', moved);
  await at(piece, start);
});
test('指の接触面積が変わっても有効な移動を巻き戻さない', async ({ page }) => {
  const pad = page.getByRole('img', {
    name: '選手とボールを動かせるサッカーボード',
  });
  const piece = page.getByRole('button', { name: 'あお 2ばん', exact: true });
  const start = await center(piece),
    moved = { x: start.x + 30, y: start.y + 10 };
  await pointer(pad, 'pointerdown', start);
  await pointer(pad, 'pointermove', moved);
  await pointer(
    pad,
    'pointermove',
    { x: moved.x + 30, y: moved.y },
    { width: 45 },
  );
  await pointer(
    pad,
    'pointerup',
    { x: moved.x + 30, y: moved.y },
    { width: 45 },
  );
  await at(piece, { x: moved.x + 30, y: moved.y });
});
test('コマをキーボードで移動し、初期配置へ戻せる', async ({ page }) => {
  const piece = page.getByRole('button', { name: 'あお 2ばん', exact: true });
  const start = await center(piece);
  await piece.focus();
  await piece.press('ArrowRight');
  await expect
    .poll(async () => (await center(piece)).x)
    .toBeGreaterThan(start.x);
  page.once('dialog', (dialog) => dialog.accept());
  await page
    .getByRole('button', { name: '初期配置に戻す', exact: true })
    .click();
  await at(piece, start);
});
test('オフラインでもボードを開いてコマを動かせる', async ({
  page,
  context,
}) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  const pad = page.getByRole('img', {
    name: '選手とボールを動かせるサッカーボード',
  });
  const ball = page.getByRole('button', { name: 'ボール', exact: true });
  const start = await center(ball),
    end = { x: start.x + 40, y: start.y };
  await pointer(pad, 'pointerdown', start);
  await pointer(pad, 'pointermove', end);
  await pointer(pad, 'pointerup', end);
  await at(ball, end);
});

test('周囲の余白にもボールを移動できる', async ({ page }) => {
  const pad = page.getByRole('img', {
    name: '選手とボールを動かせるサッカーボード',
  });
  const ball = page.getByRole('button', { name: 'ボール', exact: true });
  const rect = await pad.boundingBox();
  if (!rect) throw new Error('ボードがありません');
  const local = toScreen(
    { x: -2, y: 25 },
    createViewport(rect.width, rect.height, 68, 50),
  );
  const start = await center(ball),
    end = { x: rect.x + local.x, y: rect.y + local.y };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
  await at(ball, end);
});

test('広い指の接触でも開始でき、接触幅が変わってもドラッグできる', async ({
  page,
}) => {
  const pad = page.getByRole('img', {
    name: '選手とボールを動かせるサッカーボード',
  });
  const piece = page.getByRole('button', { name: 'あお 2ばん', exact: true });
  const start = await center(piece),
    end = { x: start.x + 35, y: start.y + 20 };
  await pointer(pad, 'pointerdown', start, { width: 40, height: 36 });
  await pointer(pad, 'pointermove', end, { width: 45, height: 38 });
  await pointer(pad, 'pointerup', end, { width: 45, height: 38 });
  await at(piece, end);
});

test('スマホのブラウザ入力経由でも広い指でコマを動かせる', async ({
  browser,
  browserName,
  baseURL,
}) => {
  test.skip(
    browserName !== 'chromium',
    'CDP の実タッチ入力は Chromium で確認する',
  );
  const context = await browser.newContext({
    baseURL,
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
  });
  try {
    const mobile = await context.newPage();
    await mobile.goto('./#board');
    const piece = mobile.getByRole('button', {
      name: 'あお 2ばん',
      exact: true,
    });
    await piece.scrollIntoViewIfNeeded();
    const start = await center(piece),
      end = { x: start.x + 35, y: start.y + 20 };
    const session = await context.newCDPSession(mobile);
    // DOM への合成イベントではなく、ブラウザの当たり判定と Pointer Capture を通す。
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ ...start, radiusX: 20, radiusY: 18, id: 1 }],
    });
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ ...end, radiusX: 23, radiusY: 19, id: 1 }],
    });
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    await at(piece, end);
  } finally {
    await context.close();
  }
});
