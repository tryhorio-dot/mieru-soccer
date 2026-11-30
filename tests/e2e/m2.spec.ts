import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
async function center(element: Locator) {
  const b = await element.boundingBox();
  if (!b) throw new Error('要素がありません');
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
async function at(element: Locator, point: { x: number; y: number }) {
  await expect
    .poll(async () => {
      const p = await center(element);
      return Math.hypot(p.x - point.x, p.y - point.y);
    })
    .toBeLessThan(1);
}
async function options(page: Page) {
  await page
    .getByRole('button', { name: '人数・配置・グラウンドの設定', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
}
async function close(page: Page) {
  await page
    .getByRole('button', { name: 'ボードに戻る', exact: true })
    .first()
    .click();
}
async function pointer(
  pad: Locator,
  type: string,
  point: { x: number; y: number },
  id: number,
) {
  await pad.dispatchEvent(type, {
    pointerType: 'touch',
    pointerId: id,
    button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    width: 10,
    height: 10,
    clientX: point.x,
    clientY: point.y,
  });
}
test.beforeEach(async ({ page }) => {
  await page.goto('./#board');
  await expect(
    page.getByRole('button', { name: 'ボール', exact: true }),
  ).toBeVisible();
});
test('グラウンドは屋外5・8・11人制だけを選べる', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  const select = page.getByRole('combobox', { name: '人数制', exact: true });
  await expect(select.locator('option')).toHaveCount(3);
  for (const [id, count] of [
    ['F5S', 11],
    ['F8', 17],
    ['F11', 23],
  ] as const) {
    await select.selectOption(id);
    await expect(page.locator('.board-piece-target')).toHaveCount(count);
  }
});

test('チームごとに人数と配置を変え、相手とボールは保持する', async ({
  page,
}) => {
  const away = page.getByRole('button', { name: 'あか 2ばん', exact: true }),
    ball = page.getByRole('button', { name: 'ボール', exact: true });
  const before = await center(away),
    ballBefore = await center(ball);
  await options(page);
  await page
    .getByRole('combobox', { name: 'あおの人数', exact: true })
    .selectOption('11');
  await close(page);
  await page
    .getByRole('combobox', { name: 'あおのフォーメーション', exact: true })
    .selectOption('F11-4-3-3');
  await page.evaluate(() => window.scrollTo(0, 0));
  await at(away, before);
  await at(ball, ballBefore);
  await expect(
    page.getByRole('button', { name: 'あお 11ばん', exact: true }),
  ).toBeVisible();
  await options(page);
  await page
    .getByRole('combobox', { name: 'あかの人数', exact: true })
    .selectOption('5');
  await close(page);
  await expect(
    page.getByRole('button', { name: 'あか 8ばん', exact: true }),
  ).toHaveCount(0);
  await expect(page.locator('.board-piece-target')).toHaveCount(17);
});
test('現在の配置を端末内に保存し、再読み込み後に選んで復元・削除できる', async ({
  page,
}) => {
  const piece = page.getByRole('button', { name: 'あお 2ばん', exact: true }),
    start = await center(piece),
    end = { x: start.x + 35, y: start.y + 25 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  await at(piece, end);
  await options(page);
  await page
    .getByRole('textbox', { name: 'あお：保存する配置の名前', exact: true })
    .fill('テスト配置');
  await page
    .getByRole('button', { name: 'あお：このチームの配置を保存', exact: true })
    .click();
  await expect(
    page.getByText('配置をこの端末に保存しました。', { exact: true }),
  ).toBeVisible();
  await close(page);
  const selected = await page
    .getByRole('combobox', { name: 'あおのフォーメーション', exact: true })
    .inputValue();
  await page.reload();
  await options(page);
  await expect(
    page.getByRole('button', {
      name: 'あお：このチームの配置を保存',
      exact: true,
    }),
  ).toBeEnabled();
  await expect(
    page
      .locator('.board-formations select')
      .first()
      .locator('option')
      .filter({ hasText: 'テスト配置' }),
  ).toHaveCount(1);
  await close(page);
  await page
    .getByRole('combobox', { name: 'あおのフォーメーション', exact: true })
    .selectOption(selected);
  await page.evaluate(() => window.scrollTo(0, 0));
  await at(piece, end);
  await options(page);
  page.once('dialog', (d) => d.accept());
  await page
    .getByRole('button', { name: 'あお：選んだ保存配置を削除', exact: true })
    .click();
  await expect(
    page.getByText('保存配置を削除しました。', { exact: true }),
  ).toBeVisible();
  await page.reload();
  await options(page);

  await expect(
    page.getByRole('button', {
      name: 'あお：このチームの配置を保存',
      exact: true,
    }),
  ).toBeEnabled();
  await expect(
    page
      .locator('.board-formations select')
      .first()
      .locator('option')
      .filter({ hasText: 'テスト配置' }),
  ).toHaveCount(0);
});
test('グラウンド寸法を比率で反映し、不正な土台・寸法を拒否する', async ({
  page,
}) => {
  page.on('dialog', (d) => d.accept());
  await page
    .getByRole('combobox', { name: '人数制', exact: true })
    .selectOption('F8');
  await options(page);
  await page
    .getByRole('combobox', { name: 'ラインの土台', exact: true })
    .selectOption('SCALED_EIGHT');
  await page
    .getByRole('spinbutton', { name: '縦の長さ（m）', exact: true })
    .fill('40');
  await page
    .getByRole('spinbutton', { name: '横の長さ（m）', exact: true })
    .fill('20');
  await page
    .getByRole('checkbox', { name: 'オフサイドを使う', exact: true })
    .uncheck();
  await page
    .getByRole('button', { name: 'グラウンドに反映する', exact: true })
    .click();
  await expect(
    page.getByText(
      'グラウンドを変更しました。コマの位置は比率で合わせています。',
      { exact: true },
    ),
  ).toBeVisible();
  await close(page);
  await expect(page.locator('.board-caption')).toContainText('40 × 20m');
  await expect(page.locator('.board-caption')).toContainText('5 × 2.15m');
  await options(page);
  await page
    .getByRole('combobox', { name: 'ラインの土台', exact: true })
    .selectOption('ELEVEN');
  await page
    .getByRole('button', { name: 'グラウンドに反映する', exact: true })
    .click();
  await expect(
    page.getByRole('alert').filter({ hasText: '寸法を確認してください。' }),
  ).toBeVisible();
  await close(page);
  await expect(page.locator('.board-caption')).toContainText('40 × 20m');
});
test('ボタン・ホイール・画面移動がコマの座標を変えない', async ({ page }) => {
  const pad = page.getByRole('img', {
      name: '選手とボールを動かせるサッカーボード',
    }),
    ball = page.getByRole('button', { name: 'ボール', exact: true });
  const before = await center(ball);
  await page.getByRole('button', { name: '拡大する', exact: true }).click();
  await expect(page.getByLabel('拡大率', { exact: true })).toHaveText('125%');
  const b = await pad.boundingBox();
  if (!b) throw new Error('ボードがありません');
  await pad.dispatchEvent('wheel', {
    deltaY: -250,
    clientX: b.x + b.width / 2,
    clientY: b.y + b.height / 2,
  });
  await expect
    .poll(async () =>
      parseInt(await page.getByLabel('拡大率', { exact: true }).innerText()),
    )
    .toBeGreaterThan(125);
  const start = await center(ball),
    end = { x: start.x + 30, y: start.y + 20 };
  await page
    .getByRole('button', { name: 'ボードを動かす', exact: true })
    .click();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  await at(ball, end);
  await page.getByRole('button', { name: '表示を戻す', exact: true }).click();
  await at(ball, before);
});
test('2本指で中心を保って拡大・移動し、キャンセルで表示を復元する', async ({
  page,
}) => {
  const pad = page.getByRole('img', {
      name: '選手とボールを動かせるサッカーボード',
    }),
    ball = page.getByRole('button', { name: 'ボール', exact: true }),
    c = await center(ball);
  const a = { x: c.x - 40, y: c.y },
    b = { x: c.x + 40, y: c.y },
    a2 = { x: c.x - 60, y: c.y + 15 },
    b2 = { x: c.x + 100, y: c.y + 15 };
  await pointer(pad, 'pointerdown', a, 11);
  await pointer(pad, 'pointerdown', b, 12);
  await pointer(pad, 'pointermove', a2, 11);
  await pointer(pad, 'pointermove', b2, 12);
  await pointer(pad, 'pointerup', b2, 12);
  await pointer(pad, 'pointerup', a2, 11);
  await expect(page.getByLabel('拡大率', { exact: true })).toHaveText('200%');
  await at(ball, { x: c.x + 20, y: c.y + 15 });
  const d = await center(ball);
  await pointer(pad, 'pointerdown', { x: d.x - 40, y: d.y }, 11);
  await pointer(pad, 'pointerdown', { x: d.x + 40, y: d.y }, 12);
  await pointer(pad, 'pointermove', { x: d.x + 100, y: d.y }, 12);
  await pointer(pad, 'pointercancel', { x: d.x + 100, y: d.y }, 12);
  await pointer(pad, 'pointerup', { x: d.x - 40, y: d.y }, 11);
  await expect(page.getByLabel('拡大率', { exact: true })).toHaveText('200%');
  await at(ball, d);
  await page.getByRole('button', { name: '表示を戻す', exact: true }).click();
  await at(ball, c);
});
test('拡大したままドラッグしてもメートル座標への変換がずれない', async ({
  page,
}) => {
  const piece = page.getByRole('button', { name: 'あお 2ばん', exact: true }),
    before = await center(piece);
  await page.getByRole('button', { name: '拡大する', exact: true }).click();
  await page.getByRole('button', { name: '拡大する', exact: true }).click();
  await expect(page.getByLabel('拡大率', { exact: true })).toHaveText('156%');
  const start = await center(piece);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 40, start.y + 20);
  await page.mouse.up();
  await page.getByRole('button', { name: '表示を戻す', exact: true }).click();
  await at(piece, { x: before.x + 40 / 1.5625, y: before.y + 20 / 1.5625 });
});
test('ハーフ表示と攻める向きを切り替えられる', async ({ page }) => {
  await options(page);
  await page
    .getByRole('combobox', { name: '表示する範囲', exact: true })
    .selectOption('HALF_ATTACK');
  await close(page);
  await expect(
    page.getByRole('button', {
      name: 'あお 1ばん（ゴールキーパー）',
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', {
      name: 'あか 1ばん（ゴールキーパー）',
      exact: true,
    }),
  ).toBeVisible();
  await options(page);
  await page
    .getByRole('button', { name: '攻める向きを反転する', exact: true })
    .click();
  await page
    .getByRole('combobox', { name: '表示する範囲', exact: true })
    .selectOption('HALF_DEFENSE');
  await close(page);
  await expect(
    page.getByRole('button', {
      name: 'あお 1ばん（ゴールキーパー）',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: 'あか 1ばん（ゴールキーパー）',
      exact: true,
    }),
  ).toHaveCount(0);
  await options(page);
  await page
    .getByRole('combobox', { name: '表示する範囲', exact: true })
    .selectOption('FULL');
  await close(page);
  await expect(page.locator('.board-piece-target')).toHaveCount(17);
});
test('スマホ幅でも設定と11人制を表示できる', async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 800 });
  page.on('dialog', (d) => d.accept());
  await page
    .getByRole('combobox', { name: '人数制', exact: true })
    .selectOption('F11');
  await options(page);
  await page.screenshot({
    path: info.outputPath('settings-mobile.png'),
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await close(page);
  await page.screenshot({
    path: info.outputPath('11-mobile.png'),
    fullPage: true,
  });
});
test('保存できないときにエラーを表示する', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(IDBFactory.prototype, 'open', {
      value: () => {
        throw new DOMException('保存不可', 'SecurityError');
      },
    });
  });
  await page.reload();
  await options(page);
  await expect(
    page.getByText('保存した配置を読み込めませんでした。', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('textbox', { name: 'あお：保存する配置の名前', exact: true })
    .fill('テスト配置');
  await page
    .getByRole('button', { name: 'あお：このチームの配置を保存', exact: true })
    .click();
  await expect(
    page.getByRole('alert').filter({ hasText: '配置を保存できませんでした。' }),
  ).toBeVisible();
});
test('オフラインで人数・拡大率を変更し、フォーメーションも保存できる', async ({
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
  await options(page);
  await page
    .getByRole('combobox', { name: 'あおの人数', exact: true })
    .selectOption('5');
  await page
    .getByRole('textbox', { name: 'あお：保存する配置の名前', exact: true })
    .fill('オフライン配置');
  await page
    .getByRole('button', { name: 'あお：このチームの配置を保存', exact: true })
    .click();
  await expect(
    page.getByText('配置をこの端末に保存しました。', { exact: true }),
  ).toBeVisible();
  await close(page);
  await expect(page.locator('.board-piece-target')).toHaveCount(14);
  await page.getByRole('button', { name: '拡大する', exact: true }).click();
  await expect(page.getByLabel('拡大率', { exact: true })).toHaveText('125%');
});

test('屋外5人制でもオフサイド有無を設定できる', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await page
    .getByRole('combobox', { name: '人数制', exact: true })
    .selectOption('F5S');
  await options(page);
  const offside = page.getByRole('checkbox', {
    name: 'オフサイドを使う',
    exact: true,
  });
  await offside.check();
  await page
    .getByRole('button', { name: 'グラウンドに反映する', exact: true })
    .click();
  await close(page);
  await expect(
    page.getByRole('button', { name: 'オフサイドラインを表示', exact: true }),
  ).toBeEnabled();
});
