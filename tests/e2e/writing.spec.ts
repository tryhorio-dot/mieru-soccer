import { test, expect } from '@playwright/test';
import type { Page, Locator } from '@playwright/test';
async function pad(page: Page) {
  const el = page.getByRole('img', {
    name: '選手とボールを動かせるサッカーボード',
  });
  await el.scrollIntoViewIfNeeded();
  return el;
}
async function point(el: Locator, x = 0.35, y = 0.3) {
  const r = await el.boundingBox();
  if (!r) throw new Error('ボードがありません');
  return { x: r.x + r.width * x, y: r.y + r.height * y };
}
async function pointer(
  el: Locator,
  type: string,
  p: { x: number; y: number },
  extra: Record<string, string | number> = {},
) {
  await el.dispatchEvent(type, {
    pointerType: 'touch',
    pointerId: 101,
    button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    width: 10,
    height: 10,
    pressure: 0.5,
    clientX: p.x,
    clientY: p.y,
    ...extra,
  });
}
async function stroke(
  el: Locator,
  a: { x: number; y: number },
  b: { x: number; y: number },
  extra: Record<string, string | number> = {},
) {
  await pointer(el, 'pointerdown', a, extra);
  await pointer(el, 'pointermove', b, extra);
  await pointer(el, 'pointerup', b, extra);
}
async function properties(page: Page) {
  const details = page.locator('.writing-options');
  if (
    !(await details.getAttribute('open')) &&
    !(await details.evaluate((e) => e.hasAttribute('open')))
  )
    await details.locator('summary').click();
}
async function fingers(page: Page) {
  await properties(page);
  await page
    .getByRole('checkbox', { name: '指・マウスでも描く', exact: true })
    .check();
}
async function center(el: Locator) {
  const r = await el.boundingBox();
  if (!r) throw new Error('書き込みがありません');
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}
test.beforeEach(async ({ page }) => {
  await page.goto('./#board');
  await expect(
    page.getByRole('button', { name: 'ペン', exact: true }),
  ).toBeVisible();
});
test('既定では指でコマを動かし、ペンで線を書ける', async ({ page }) => {
  await page.getByRole('button', { name: 'ペン', exact: true }).click();
  const el = await pad(page),
    piece = page.getByRole('button', { name: 'あお 2ばん', exact: true }),
    start = await center(piece),
    end = { x: start.x + 20, y: start.y + 10 };
  await stroke(el, start, end, { width: 40, height: 35 });
  await expect.poll(async () => (await center(piece)).x).toBeCloseTo(end.x, 0);
  await expect(
    page.getByRole('button', { name: 'ペンの線 1', exact: true }),
  ).toHaveCount(0);
  const a = await point(el),
    b = await point(el, 0.6, 0.4);
  await stroke(el, a, b, {
    pointerType: 'pen',
    width: 1,
    height: 1,
    pressure: 0.8,
  });
  await expect(
    page.getByRole('button', { name: 'ペンの線 1', exact: true }),
  ).toHaveCount(1);
  expect(
    await page.locator('.board-ink').evaluate((c) => {
      const canvas = c as HTMLCanvasElement;
      return canvas
        .getContext('2d')!
        .getImageData(0, 0, canvas.width, canvas.height)
        .data.some((v, i) => i % 4 === 3 && v > 0);
    }),
  ).toBe(true);
});
test('全ての図形・3種類の矢印・文字を描ける', async ({ page }, info) => {
  await fingers(page);
  for (const tool of ['ペン', '直線の矢印', '曲線の矢印', '丸・楕円', '四角']) {
    await page.getByRole('button', { name: tool, exact: true }).click();
    const el = await pad(page);
    await stroke(el, await point(el), await point(el, 0.65, 0.5));
  }
  for (const style of ['pass', 'dribble']) {
    await properties(page);
    await page
      .getByRole('combobox', { name: '矢印の線', exact: true })
      .selectOption(style);
    await page.getByRole('button', { name: '直線の矢印', exact: true }).click();
    const el = await pad(page);
    await stroke(el, await point(el, 0.2, 0.55), await point(el, 0.7, 0.65));
  }
  await page.getByRole('button', { name: '多角形', exact: true }).click();
  let el = await pad(page);
  for (const [x, y] of [
    [0.2, 0.2],
    [0.4, 0.2],
    [0.3, 0.45],
  ]) {
    const p = await point(el, x, y);
    await stroke(el, p, p);
  }
  await page
    .getByRole('button', { name: '多角形を閉じる', exact: true })
    .click();
  await page.getByRole('button', { name: '文字', exact: true }).click();
  el = await pad(page);
  const p = await point(el, 0.5, 0.55);
  await stroke(el, p, p);
  await page
    .getByRole('textbox', { name: 'ボードに置く文字', exact: true })
    .fill('ひろがろう');
  await page.getByRole('button', { name: '置く', exact: true }).click();
  await expect(
    page.locator('.board-piece-targets').last().locator('button'),
  ).toHaveCount(9);
  await page.screenshot({
    path: info.outputPath('all-tools.png'),
    fullPage: true,
  });
});
test('選択・ドラッグ・色変更・キーボード移動・削除と取り消しができる', async ({
  page,
}) => {
  await fingers(page);
  await page.getByRole('button', { name: '四角', exact: true }).click();
  const el = await pad(page),
    a = await point(el, 0.25, 0.25),
    b = await point(el, 0.5, 0.45);
  await stroke(el, a, b);
  const item = page.getByRole('button', { name: '四角 1', exact: true }),
    before = await center(item);
  await page.getByRole('button', { name: '移動・選択', exact: true }).click();
  await pad(page);
  const edge = { x: (a.x + b.x) / 2, y: a.y };
  await page.mouse.move(edge.x, edge.y);
  await page.mouse.down();
  await page.mouse.move(edge.x + 22, edge.y + 12);
  await page.mouse.up();
  await expect
    .poll(async () => (await center(item)).x)
    .toBeCloseTo(before.x + 22, 0);
  await properties(page);
  await page.getByRole('button', { name: '赤', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '赤', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await item.focus();
  const moved = await center(item);
  await item.press('ArrowRight');
  await expect
    .poll(async () => (await center(item)).x)
    .toBeGreaterThan(moved.x);
  await item.press('Delete');
  await expect(item).toHaveCount(0);
  await page
    .getByRole('button', { name: '書き込みを取り消す', exact: true })
    .click();
  await expect(item).toHaveCount(1);
  await page
    .getByRole('button', { name: '書き込みをやり直す', exact: true })
    .click();
  await expect(item).toHaveCount(0);
});
test('曲がり点をドラッグとキーボードで動かせる', async ({ page }) => {
  await fingers(page);
  await page.getByRole('button', { name: '曲線の矢印', exact: true }).click();
  const el = await pad(page);
  const ball = page.getByRole('button', { name: 'ボール', exact: true }),
    ballBefore = await center(ball);
  await stroke(
    el,
    { x: ballBefore.x - 100, y: ballBefore.y - 200 / 3 },
    { x: ballBefore.x + 100, y: ballBefore.y - 200 / 3 },
  );
  await page.getByRole('button', { name: '移動・選択', exact: true }).click();
  await pad(page);
  const ballBeforeDrag = await center(ball);
  const handle = page.getByRole('button', { name: '曲がり点', exact: true }),
    p = await center(handle);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x, p.y + 25);
  await page.mouse.up();
  await expect
    .poll(async () => Math.abs((await center(handle)).y - (p.y + 25)))
    .toBeLessThan(1);
  await expect
    .poll(async () =>
      Math.hypot(
        (await center(ball)).x - ballBeforeDrag.x,
        (await center(ball)).y - ballBeforeDrag.y,
      ),
    )
    .toBeLessThan(1);
  await handle.focus();
  await handle.press('ArrowLeft');
  await expect.poll(async () => (await center(handle)).x).toBeLessThan(p.x);
});
test('速い消しゴムで線を丸ごと消し、キャンセルと全部消すも戻せる', async ({
  page,
}) => {
  await fingers(page);
  await page.getByRole('button', { name: 'ペン', exact: true }).click();
  const el = await pad(page),
    a = await point(el, 0.25, 0.35),
    b = await point(el, 0.65, 0.35),
    item = page.getByRole('button', { name: 'ペンの線 1', exact: true });
  await stroke(el, a, b);
  await page.getByRole('button', { name: '消しゴム', exact: true }).click();
  const from = await point(el, 0.45, 0.2),
    to = await point(el, 0.45, 0.5);
  await pointer(el, 'pointerdown', from);
  await pointer(el, 'pointermove', to);
  await pointer(el, 'pointercancel', to);
  await expect(item).toHaveCount(1);
  await stroke(el, from, to);
  await expect(item).toHaveCount(0);
  await page
    .getByRole('button', { name: '書き込みを取り消す', exact: true })
    .click();
  await expect(item).toHaveCount(1);
  page.once('dialog', (d) => d.dismiss());
  await page
    .getByRole('button', { name: '書き込みを全部消す', exact: true })
    .click();
  await expect(item).toHaveCount(1);
  page.once('dialog', (d) => d.accept());
  await page
    .getByRole('button', { name: '書き込みを全部消す', exact: true })
    .click();
  await expect(item).toHaveCount(0);
  await page
    .getByRole('button', { name: '書き込みを取り消す', exact: true })
    .click();
  await expect(item).toHaveCount(1);
  await expect(
    page.locator('.board-piece-targets').first().locator('button'),
  ).toHaveCount(17);
});
test('ペンのホバー・直後の指を抑止し、ボタンで一時的に消せる', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'ペン', exact: true }).click();
  const el = await pad(page),
    a = await point(el),
    b = await point(el, 0.65, 0.4);
  await pointer(el, 'pointermove', a, {
    pointerType: 'pen',
    buttons: 0,
    pressure: 0,
  });
  await stroke(el, a, b);
  await expect(
    page.getByRole('button', { name: 'ペンの線 1', exact: true }),
  ).toHaveCount(0);
  await stroke(el, a, b, { pointerType: 'pen', pressure: 0.7 });
  await page.getByRole('button', { name: '移動・選択', exact: true }).click();
  await stroke(el, a, b, { pointerType: 'pen', button: 5, buttons: 32 });
  await expect(
    page.getByRole('button', { name: 'ペンの線 1', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: '移動・選択', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});
test('描画のキャンセル・2本指・大きい手のひらで誤った線を確定しない', async ({
  page,
}) => {
  await fingers(page);
  await page.getByRole('button', { name: 'ペン', exact: true }).click();
  const el = await pad(page),
    a = await point(el),
    b = await point(el, 0.55, 0.4),
    item = page.getByRole('button', { name: 'ペンの線 1', exact: true });
  await pointer(el, 'pointerdown', a);
  await pointer(el, 'pointermove', b);
  await pointer(el, 'pointercancel', b);
  await expect(item).toHaveCount(0);
  await stroke(el, a, b, { width: 80, height: 90 });
  await expect(item).toHaveCount(0);
  await pointer(el, 'pointerdown', a);
  await pointer(el, 'pointermove', b);
  await pointer(el, 'pointerdown', { x: b.x + 40, y: b.y }, { pointerId: 102 });
  await pointer(el, 'pointermove', { x: b.x + 80, y: b.y }, { pointerId: 102 });
  await pointer(el, 'pointerup', { x: b.x + 80, y: b.y }, { pointerId: 102 });
  await pointer(el, 'pointerup', b);
  await expect(item).toHaveCount(0);
  await stroke(el, a, b, { width: 40, height: 38 });
  await expect(item).toHaveCount(1);
});
test('スマホ幅で文字と表示切り替え、右側ツールとオフライン描画が使える', async ({
  page,
  context,
}, info) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await fingers(page);
  await page
    .getByRole('combobox', { name: 'ツールの位置', exact: true })
    .selectOption('right');
  await page.getByRole('button', { name: 'ペン', exact: true }).click();
  const el = await pad(page);
  await stroke(el, await point(el), await point(el, 0.6, 0.4));
  const item = page.getByRole('button', { name: 'ペンの線 1', exact: true });
  await expect(item).toHaveCount(1);
  await properties(page);
  await page
    .getByRole('checkbox', { name: '書き込みを表示', exact: true })
    .uncheck();
  await expect(item).toHaveCount(0);
  await page
    .getByRole('checkbox', { name: '書き込みを表示', exact: true })
    .check();
  await expect(item).toHaveCount(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath('writing-mobile.png'),
    fullPage: true,
  });
});

test('筆圧の太さを変えられ、オフにすると一定になる', async ({ page }) => {
  await properties(page);
  await page
    .getByRole('combobox', { name: '線の太さ', exact: true })
    .selectOption('0.6');
  await page.getByRole('button', { name: 'ペン', exact: true }).click();
  const el = await pad(page),
    a = await point(el, 0.25, 0.25),
    b = await point(el, 0.65, 0.25),
    c = await point(el, 0.25, 0.6),
    d = await point(el, 0.65, 0.6);
  await stroke(el, a, b, { pointerType: 'pen', pressure: 0.1 });
  await stroke(el, c, d, { pointerType: 'pen', pressure: 1 });
  // 選択枠を測定に含めず、描画フレームの完了後に線そのものの太さを読む。
  const blankPoint = await point(el, 0.05, 0.05);
  await stroke(el, blankPoint, blankPoint, { pointerType: 'mouse' });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
  );
  async function thickness(p: { x: number; y: number }) {
    return page.locator('.board-ink').evaluate((node, pos) => {
      const canvas = node as HTMLCanvasElement,
        r = canvas.getBoundingClientRect(),
        ratio = canvas.width / r.width;
      const x = Math.round((pos.x - r.x) * ratio),
        y = Math.round((pos.y - r.y) * ratio);
      const data = canvas.getContext('2d')!.getImageData(x, y - 20, 1, 41).data;
      return Array.from(data).filter((value, i) => i % 4 === 3 && value > 128)
        .length;
    }, p);
  }
  const thin = await thickness({ x: (a.x + b.x) / 2, y: a.y }),
    thick = await thickness({ x: (c.x + d.x) / 2, y: c.y });
  expect(thick).toBeGreaterThan(thin);
  await properties(page);
  await page
    .getByRole('checkbox', { name: '筆圧でペンの太さを変える', exact: true })
    .uncheck();
  page.once('dialog', (dialog) => dialog.accept());
  await page
    .getByRole('button', { name: '書き込みを全部消す', exact: true })
    .click();
  await pad(page);
  await stroke(el, a, b, { pointerType: 'pen', pressure: 0.1 });
  await stroke(el, c, d, { pointerType: 'pen', pressure: 1 });
  await stroke(el, blankPoint, blankPoint, { pointerType: 'mouse' });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
  );
  // ピクセルの丸めで1pxだけ変わる場合は、同じ太さとして扱う。
  expect(
    Math.abs(
      (await thickness({ x: (a.x + b.x) / 2, y: a.y })) -
        (await thickness({ x: (c.x + d.x) / 2, y: c.y })),
    ),
  ).toBeLessThanOrEqual(1);
});
test('スマホのブラウザ入力経由で指がきできる', async ({
  browser,
  browserName,
  baseURL,
}) => {
  test.skip(
    browserName !== 'chromium',
    'CDP のタッチ入力は Chromium で確認する',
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
    await mobile
      .getByRole('checkbox', { name: '指・マウスでも描く', exact: true })
      .check();
    await mobile.getByRole('button', { name: 'ペン', exact: true }).click();
    const el = await pad(mobile),
      a = await point(el),
      b = await point(el, 0.65, 0.4),
      session = await context.newCDPSession(mobile);
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ ...a, radiusX: 20, radiusY: 18, id: 1 }],
    });
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ ...b, radiusX: 23, radiusY: 19, id: 1 }],
    });
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    await expect(
      mobile.getByRole('button', { name: 'ペンの線 1', exact: true }),
    ).toHaveCount(1);
  } finally {
    await context.close();
  }
});

test('文字ツールでも2本指ズームでき、タップの完了後だけ文字入力を開く', async ({
  page,
}) => {
  await fingers(page);
  await page.getByRole('button', { name: '文字', exact: true }).click();
  const el = await pad(page),
    a = await point(el, 0.4, 0.4),
    b = await point(el, 0.6, 0.4),
    dialog = page.getByRole('dialog', { name: '文字を置く', exact: true });
  await pointer(el, 'pointerdown', a);
  await expect(dialog).toBeHidden();
  await pointer(el, 'pointerdown', b, { pointerId: 102 });
  await pointer(el, 'pointermove', { x: b.x + 60, y: b.y }, { pointerId: 102 });
  await pointer(el, 'pointerup', { x: b.x + 60, y: b.y }, { pointerId: 102 });
  await pointer(el, 'pointerup', a);
  await expect(dialog).toBeHidden();
  expect(
    parseInt(await page.getByLabel('拡大率', { exact: true }).innerText()),
  ).toBeGreaterThan(100);
  await pointer(el, 'pointerdown', a);
  await pointer(el, 'pointercancel', a);
  await expect(dialog).toBeHidden();
  await stroke(el, a, a);
  await expect(dialog).toBeVisible();
  await page
    .getByRole('textbox', { name: 'ボードに置く文字', exact: true })
    .fill('まえ');
  await page.getByRole('button', { name: '置く', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '文字 1', exact: true }),
  ).toHaveCount(1);
});
