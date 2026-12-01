import { test, expect } from '@playwright/test';
import type { Page, Locator } from '@playwright/test';
import { createViewport, toScreen } from '../../src/domain/board/viewport';
async function open(page: Page) {
  await page.getByRole('button', { name: '表示するもの', exact: true }).click();
}
async function close(page: Page) {
  await page
    .getByRole('button', { name: '表示を閉じる', exact: true })
    .first()
    .click();
}
async function pad(page: Page) {
  const el = page.getByRole('img', {
    name: '選手とボールを動かせるサッカーボード',
  });
  await el.scrollIntoViewIfNeeded();
  return el;
}
async function center(el: Locator) {
  const r = await el.boundingBox();
  if (!r) throw new Error('コマがありません');
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}
async function world(
  page: Page,
  x: number,
  y: number,
  length = 68,
  width = 50,
  zoom = 1,
) {
  const r = await (await pad(page)).boundingBox();
  if (!r) throw new Error('ボードがありません');
  const p = toScreen(
    { x, y },
    createViewport(r.width, r.height, length, width),
  );
  return {
    x: r.x + r.width / 2 + (p.x - r.width / 2) * zoom,
    y: r.y + r.height / 2 + (p.y - r.height / 2) * zoom,
  };
}
async function pointer(el: Locator, type: string, p: { x: number; y: number }) {
  await el.dispatchEvent(type, {
    pointerType: 'touch',
    pointerId: 72,
    button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    width: 10,
    height: 10,
    clientX: p.x,
    clientY: p.y,
  });
}
async function move(page: Page, label: string, x: number, y: number) {
  const el = await pad(page),
    start = await center(
      page.getByRole('button', { name: label, exact: true }),
    ),
    end = await world(page, x, y);
  await pointer(el, 'pointerdown', start);
  await pointer(el, 'pointermove', end);
  await pointer(el, 'pointerup', end);
}
async function hash(page: Page, selector = '.board-overlays') {
  return page.locator(selector).evaluate((node) => {
    const c = node as HTMLCanvasElement,
      data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (const n of data) h = (h * 31 + n) >>> 0;
    return h;
  });
}
async function amberLine(page: Page, x: number, y = 8, zoom = 1) {
  const p = await world(page, x, y, 68, 50, zoom);
  return page.locator('.board-overlays').evaluate((node, point) => {
    const c = node as HTMLCanvasElement,
      r = c.getBoundingClientRect(),
      d = c.width / r.width,
      data = c
        .getContext('2d')!
        .getImageData(
          Math.round((point.x - r.x) * d) - 5,
          Math.round((point.y - r.y) * d) - 5,
          11,
          11,
        ).data;
    for (let i = 0; i < data.length; i += 4)
      if (
        data[i] > 220 &&
        data[i + 1] > 150 &&
        data[i + 2] < 190 &&
        data[i + 3] > 120
      )
        return true;
    return false;
  }, p);
}
test.beforeEach(async ({ page }) => {
  await page.goto('./#board');
  await expect(
    page.getByRole('button', { name: '表示するもの', exact: true }),
  ).toBeVisible();
});
test('オフサイドラインと目印が選手・ボールに追従し、途中の取消しも戻る', async ({
  page,
}) => {
  await page
    .getByRole('button', { name: '人数・配置・グラウンドの設定', exact: true })
    .click();
  await page
    .getByRole('combobox', { name: 'あかの人数', exact: true })
    .selectOption('5');
  await page
    .getByRole('button', { name: 'ボードに戻る', exact: true })
    .first()
    .click();
  for (const n of [3, 4, 5]) await move(page, 'あか ' + n + 'ばん', 72, n * 5);
  await move(page, 'あか 1ばん（ゴールキーパー）', 66, 25);
  await move(page, 'あか 2ばん', 53, 20);
  await move(page, 'ボール', 28, 25);
  await move(page, 'あお 2ばん', 56, 18);
  await open(page);
  await page
    .getByRole('checkbox', { name: 'オフサイドライン', exact: true })
    .check();
  await page
    .getByRole('checkbox', {
      name: 'オフサイドの位置に目印をつける',
      exact: true,
    })
    .check();
  await page
    .getByRole('combobox', { name: '表示する守備側のライン', exact: true })
    .selectOption('AWAY');
  await close(page);
  const output = page.getByLabel('あかのゴールからラインまで（m）', {
    exact: true,
  });
  await expect(output).toHaveText('15.0');
  await expect(
    page.getByLabel('オフサイド位置の目安', { exact: true }),
  ).toContainText('あお 2ばん');
  await expect.poll(() => amberLine(page, 53)).toBe(true);
  const el = await pad(page),
    start = await center(
      page.getByRole('button', { name: 'ボール', exact: true }),
    ),
    end = await world(page, 60, 25);
  await pointer(el, 'pointerdown', start);
  await pointer(el, 'pointermove', end);
  await expect.poll(() => amberLine(page, 60)).toBe(true);
  await expect(output).toHaveText('15.0');
  await pointer(el, 'pointercancel', end);
  await expect.poll(() => amberLine(page, 53)).toBe(true);
  await expect(output).toHaveText('15.0');
  await move(page, 'ボール', 60, 25);
  await expect(output).toHaveText('8.0');
  await open(page);
  await page
    .getByRole('checkbox', { name: '相手のコマを表示', exact: true })
    .uncheck();
  await close(page);
  await expect(output).toHaveText('8.0');
});
test('全体と選手別のカバー半径を変え、元の半径に戻せる', async ({ page }) => {
  await open(page);
  await page.getByRole('checkbox', { name: 'カバー円', exact: true }).check();
  const global = page.getByRole('spinbutton', {
    name: '全員のカバー半径（m）',
    exact: true,
  });
  await expect(global).toHaveValue('2');
  await global.fill('6.5');
  await page
    .locator('.overlay-radius')
    .filter({ has: global })
    .getByRole('button', { name: '半径を反映する', exact: true })
    .click();
  await page
    .getByRole('combobox', { name: '円を変える選手', exact: true })
    .selectOption('home-2');
  let individual = page.getByRole('spinbutton', {
    name: 'この選手のカバー半径（m）',
    exact: true,
  });
  await expect(individual).toHaveValue('6.5');
  await individual.fill('3.5');
  await page
    .locator('.overlay-radius')
    .filter({ has: individual })
    .getByRole('button', { name: '半径を反映する', exact: true })
    .click();
  await close(page);
  await open(page);
  individual = page.getByRole('spinbutton', {
    name: 'この選手のカバー半径（m）',
    exact: true,
  });
  await expect(individual).toHaveValue('3.5');
  await page
    .getByRole('button', { name: '全体の半径に戻す', exact: true })
    .click();
  await expect(individual).toHaveValue('6.5');
  await close(page);
  await expect.poll(() => hash(page)).not.toBe(0);
});
test('陣地・区分け・GKの扱いを切り替え、グラウンド外には塗らない', async ({
  page,
}, info) => {
  await open(page);
  await page
    .getByRole('checkbox', { name: '陣地（いちばん近い選手）', exact: true })
    .check();
  await page
    .getByRole('combobox', { name: 'グラウンドの区分け', exact: true })
    .selectOption('THIRDS');
  await close(page);
  await pad(page);
  await expect.poll(() => hash(page)).not.toBe(0);
  const first = await hash(page);
  await open(page);
  await page
    .getByRole('checkbox', { name: '陣地の計算にGKを含める', exact: true })
    .uncheck();
  await close(page);
  await expect.poll(() => hash(page)).not.toBe(first);
  const second = await hash(page);
  await open(page);
  await page
    .getByRole('combobox', { name: 'グラウンドの区分け', exact: true })
    .selectOption('FIVE_LANES');
  await close(page);
  await expect.poll(() => hash(page)).not.toBe(second);
  expect(
    await page.locator('.board-overlays').evaluate((node) => {
      const c = node as HTMLCanvasElement;
      return c.getContext('2d')!.getImageData(0, 0, 1, 1).data[3];
    }),
  ).toBe(0);
  await page.screenshot({
    path: info.outputPath('territory.png'),
    fullPage: true,
  });
});
test('背番号と相手のコマを隠せて、再表示しても位置を保つ', async ({ page }) => {
  const el = await pad(page),
    away = page.getByRole('button', { name: 'あか 2ばん', exact: true }),
    before = await center(away);
  const original = await hash(page, 'canvas[role="img"]');
  await open(page);
  await page
    .getByRole('checkbox', { name: '背番号・ポジション名を表示', exact: true })
    .uncheck();
  await close(page);
  await pad(page);
  await expect.poll(() => hash(page, 'canvas[role="img"]')).not.toBe(original);
  await open(page);
  await page
    .getByRole('checkbox', { name: '相手のコマを表示', exact: true })
    .uncheck();
  await close(page);
  await expect(
    page.locator('.board-piece-targets').first().locator('button'),
  ).toHaveCount(9);
  await pointer(el, 'pointerdown', before);
  await pointer(el, 'pointermove', { x: before.x + 25, y: before.y });
  await pointer(el, 'pointerup', { x: before.x + 25, y: before.y });
  await open(page);
  await page
    .getByRole('checkbox', { name: '相手のコマを表示', exact: true })
    .check();
  await close(page);
  await pad(page);
  await expect
    .poll(async () =>
      Math.hypot(
        (await center(away)).x - before.x,
        (await center(away)).y - before.y,
      ),
    )
    .toBeLessThan(1);
});
test('オフサイドなしの屋外5人制では表示を無効にする', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await open(page);
  await page
    .getByRole('checkbox', { name: 'オフサイドライン', exact: true })
    .check();
  await close(page);
  for (const id of ['F5S']) {
    await page
      .getByRole('combobox', { name: '人数制', exact: true })
      .selectOption(id);
    await open(page);
    const check = page.getByRole('checkbox', {
      name: 'オフサイドライン',
      exact: true,
    });
    await expect(check).toBeDisabled();
    await expect(check).not.toBeChecked();
    if (id === 'F5')
      await expect(
        page.getByText('フットサルにはオフサイドがないため、表示できません。', {
          exact: true,
        }),
      ).toBeVisible();
    await close(page);
    await expect(
      page.getByLabel('オフサイド位置の目安', { exact: true }),
    ).toHaveCount(0);
  }
  await page
    .getByRole('combobox', { name: '人数制', exact: true })
    .selectOption('F8');
  await open(page);
  await expect(
    page.getByRole('checkbox', { name: 'オフサイドライン', exact: true }),
  ).toBeChecked();
});
test('スマホ・オフラインでも表示と図付きの説明を使える', async ({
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
  await open(page);
  await page.getByText('？ オフサイドの説明', { exact: true }).click();
  await expect(
    page.getByRole('img', { name: 'オフサイドの説明', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('checkbox', { name: 'オフサイドライン', exact: true })
    .check();
  await page.getByRole('checkbox', { name: 'カバー円', exact: true }).check();
  await page
    .getByRole('checkbox', { name: '陣地（いちばん近い選手）', exact: true })
    .check();
  await page.screenshot({
    path: info.outputPath('overlay-controls-mobile.png'),
    fullPage: true,
  });
  await close(page);
  await pad(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath('overlay-mobile.png'),
    fullPage: true,
  });
  await expect(
    page.getByLabel('あかのゴールからラインまで（m）', { exact: true }),
  ).toBeVisible();
});
test('22人の全表示でもドラッグ中に描画を更新する', async ({ page }, info) => {
  page.on('dialog', (d) => d.accept());
  await page
    .getByRole('combobox', { name: '人数制', exact: true })
    .selectOption('F11');
  await open(page);
  for (const name of [
    'オフサイドライン',
    'オフサイドの位置に目印をつける',
    'カバー円',
    '陣地（いちばん近い選手）',
  ])
    await page.getByRole('checkbox', { name, exact: true }).check();
  await page
    .getByRole('combobox', { name: 'グラウンドの区分け', exact: true })
    .selectOption('FIVE_LANES');
  await close(page);
  const el = await pad(page),
    piece = page.getByRole('button', { name: 'あお 2ばん', exact: true }),
    start = await center(piece);
  const intervals = await el.evaluate(async (node, p) => {
    const times: number[] = [],
      id = 84;
    const send = (type: string, x: number) =>
      node.dispatchEvent(
        new PointerEvent(type, {
          pointerType: 'touch',
          pointerId: id,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
          width: 10,
          height: 10,
          clientX: x,
          clientY: p.y,
          bubbles: true,
        }),
      );
    send('pointerdown', p.x);
    // 計測前にドラッグを始め、長押しとして待っている操作と区別する。
    send('pointermove', p.x + 4);
    let last = performance.now();
    for (let i = 0; i < 60; i++) {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      const now = performance.now();
      times.push(now - last);
      last = now;
      send('pointermove', p.x + 4 + ((i + 1) * 16) / 60);
    }
    send('pointerup', p.x + 20);
    return times.slice(1);
  }, start);
  await expect
    .poll(async () => (await center(piece)).x)
    .toBeGreaterThan(start.x + 19);
  const sorted = [...intervals].sort((a, b) => a - b),
    mean = intervals.reduce((s, v) => s + v, 0) / intervals.length;
  console.info(
    '22人全表示・フレーム間隔 平均 ' +
      mean.toFixed(2) +
      'ms / p95 ' +
      sorted[Math.floor(sorted.length * 0.95)].toFixed(2) +
      'ms',
  );
  await info.attach('frame-intervals.json', {
    body: JSON.stringify({
      frames: intervals.length,
      meanMs: mean,
      p95Ms: sorted[Math.floor(sorted.length * 0.95)],
    }),
    contentType: 'application/json',
  });
});

test('拡大と縦向きへの回転でもラインの座標が合う', async ({ page }) => {
  await move(page, 'ボール', 60, 25);
  await open(page);
  await page
    .getByRole('checkbox', { name: 'オフサイドライン', exact: true })
    .check();
  await page
    .getByRole('combobox', { name: '表示する守備側のライン', exact: true })
    .selectOption('AWAY');
  await close(page);
  await expect.poll(() => amberLine(page, 60)).toBe(true);
  await page.getByRole('button', { name: '拡大する', exact: true }).click();
  await expect.poll(() => amberLine(page, 60, 8, 1.25)).toBe(true);
  await page.setViewportSize({ width: 360, height: 800 });
  await pad(page);
  await expect(page.locator('.board-stage')).toHaveAttribute(
    'data-rotation',
    'portrait',
  );
  await expect.poll(() => amberLine(page, 60, 8, 1.25)).toBe(true);
  await expect(
    page.getByLabel('あかのゴールからラインまで（m）', { exact: true }),
  ).toHaveText('8.0');
});
