import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { BoardDocument } from '../../src/domain/workspace/document';
import { readFile } from 'node:fs/promises';
import { createViewport, toScreen } from '../../src/domain/board/viewport';
async function click(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click();
}
async function close(page: Page) {
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^(ボードに戻る|表示を閉じる)$/ })
    .first()
    .click();
}
async function exportDocument(page: Page): Promise<BoardDocument> {
  await click(page, '作品ファイルを作る');
  const download = page.waitForEvent('download');
  await click(page, 'ダウンロード');
  const file = await download;
  return JSON.parse(
    await readFile((await file.path())!, 'utf8'),
  ) as BoardDocument;
}
async function scene(page: Page) {
  await page.goto('./#board');
  await click(page, '作品・保存・共有');
  const document = await exportDocument(page);
  const positions: Record<string, [number, number]> = {
    'home-1': [10, 25],
    'home-2': [20, 5],
    'home-3': [30, 25],
    'home-4': [20, 45],
    'away-1': [15, 15],
    'away-2': [20, 29],
    ball: [10, 25],
  };
  const pieces = document.content.pieces.map((p, index) => {
    const [x, y] = positions[p.id] ?? [-4, index];
    return { ...p, x, y };
  });
  document.content.pieces = pieces;
  document.content.steps = document.content.steps.map((step) => ({
    ...step,
    pieces,
  }));
  await page
    .getByLabel('作品・バックアップを読み込む', { exact: true })
    .setInputFiles({
      name: 'tactics.tacboard',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(document)),
    });
  await expect(page.locator('.workspace-dialog')).not.toBeVisible();
}
async function colors(page: Page) {
  return page.locator('.board-overlays').evaluate((node) => {
    const canvas = node as HTMLCanvasElement,
      data = canvas
        .getContext('2d')!
        .getImageData(0, 0, canvas.width, canvas.height).data;
    const result = { green: 0, yellow: 0, red: 0 };
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === 159 && data[i + 1] === 241 && data[i + 2] === 138)
        result.green++;
      if (data[i] === 255 && data[i + 1] === 229 && data[i + 2] === 112)
        result.yellow++;
      if (data[i] === 255 && data[i + 1] === 139 && data[i + 2] === 136)
        result.red++;
    }
    return result;
  });
}
test('3色のパスコースがドラッグと再生に追従し、距離円もオフラインで表示できる', async ({
  page,
  context,
}, info) => {
  await scene(page);
  await click(page, '表示するもの');
  await page.getByRole('checkbox', { name: 'パスコース', exact: true }).check();
  await close(page);
  await expect
    .poll(async () =>
      Object.values(await colors(page)).every((value) => value > 5),
    )
    .toBe(true);
  const before = await colors(page);
  const canvas = page.getByRole('img', {
    name: '選手とボールを動かせるサッカーボード',
  });
  await canvas.scrollIntoViewIfNeeded();
  const r = (await canvas.boundingBox())!,
    view = createViewport(r.width, r.height, 68, 50),
    point = toScreen({ x: 20, y: 25 }, view);
  const player = page.getByRole('button', { name: 'あか 2ばん', exact: true }),
    start = (await player.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + point.x, r.y + point.y);
  await page.mouse.up();
  await expect
    .poll(async () => (await colors(page)).yellow)
    .toBeLessThan(before.yellow);
  await click(page, 'いまのステップを複製');
  await player.focus();
  for (let i = 0; i < 12; i++) await player.press('ArrowDown');
  await click(page, 'ステップ 1');
  await click(page, '再生する');
  await expect(
    page.getByRole('button', { name: 'ステップ 2', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await click(page, '表示するもの');
  await page
    .getByRole('checkbox', { name: 'セットプレーの距離', exact: true })
    .check();
  await close(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.setViewportSize({ width: 360, height: 800 });
  await click(page, '説明モードを開く');
  await expect.poll(async () => (await colors(page)).red).toBeGreaterThan(5);
  await page.screenshot({
    path: info.outputPath('tactics-mobile.png'),
    fullPage: true,
  });
});

test('右クリックで目印・名前・吹き出しと持ち主を設定し、場面保存と名前の除外を使える', async ({
  page,
}, info) => {
  await page.goto('./#board');
  const player = page.getByRole('button', { name: 'あお 2ばん', exact: true });
  const b = (await player.boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, {
    button: 'right',
  });
  await expect(
    page.getByRole('dialog', { name: '選手の目印・吹き出し' }),
  ).toBeVisible();
  await page
    .getByRole('checkbox', { name: 'わたしマーク', exact: true })
    .check();
  const name = page.getByRole('textbox', {
    name: 'わたしの名前（任意）',
    exact: true,
  });
  await name.fill('テスト');
  await name.press('Enter');
  await page
    .getByRole('combobox', { name: '吹き出し', exact: true })
    .selectOption('ヘイ！');
  await click(page, 'ボールの持ち主にする');
  await close(page);
  await click(page, 'いまのステップを複製');
  await click(page, '選手の目印・吹き出し');
  await page.getByLabel('設定する選手', { exact: true }).selectOption('home-2');
  await page.getByLabel('吹き出し', { exact: true }).selectOption('もどれ！');
  await close(page);
  await click(page, '取り消す');
  await click(page, 'やり直す');
  await expect(page.locator('.board-notice')).toHaveText('端末に保存済み');
  await page.reload();
  await click(page, '選手の目印・吹き出し');
  await page.getByLabel('設定する選手', { exact: true }).selectOption('home-2');
  await expect(page.getByLabel('吹き出し', { exact: true })).toHaveValue(
    'もどれ！',
  );
  await close(page);
  await page.screenshot({
    path: info.outputPath('tactics-desktop.png'),
    fullPage: true,
  });
  await click(page, '作品・保存・共有');
  const stripped = await exportDocument(page);
  expect(
    stripped.content.steps[1].pieces.find((p) => p.id === 'home-2'),
  ).toMatchObject({ isMe: true, bubble: { text: 'もどれ！' } });
  expect(
    stripped.content.steps[1].pieces.find((p) => p.id === 'home-2'),
  ).not.toHaveProperty('meName');
  await page
    .getByRole('checkbox', {
      name: '書き出すときに「わたし」の名前を外す',
      exact: true,
    })
    .uncheck();
  const named = await exportDocument(page);
  expect(
    named.content.steps[1].pieces.find((p) => p.id === 'home-2')?.meName,
  ).toBe('テスト');
});

test('タッチの長押しで選手メニューを開き、途中の移動では開かない', async ({
  page,
}) => {
  await page.goto('./#board');
  const player = page.getByRole('button', { name: 'あお 2ばん', exact: true }),
    p = (await player.boundingBox())!;
  const canvas = page.getByRole('img', {
    name: '選手とボールを動かせるサッカーボード',
  });
  const base = {
    pointerType: 'touch',
    pointerId: 22,
    button: 0,
    buttons: 1,
    width: 10,
    height: 10,
    clientX: p.x + p.width / 2,
    clientY: p.y + p.height / 2,
  };
  await canvas.dispatchEvent('pointerdown', base);
  await expect(
    page.getByRole('dialog', { name: '選手の目印・吹き出し' }),
  ).toBeVisible();
  await canvas.dispatchEvent('pointerup', { ...base, buttons: 0 });
  await close(page);
  await canvas.dispatchEvent('pointerdown', base);
  await canvas.dispatchEvent('pointermove', {
    ...base,
    clientX: base.clientX + 30,
  });
  await canvas.dispatchEvent('pointerup', {
    ...base,
    buttons: 0,
    clientX: base.clientX + 30,
  });
  await page.waitForTimeout(650);
  await expect(
    page.getByRole('dialog', { name: '選手の目印・吹き出し' }),
  ).not.toBeVisible();
});

test('屋外5人制の距離は未設定で始まり、大会の値を入力して保存できる', async ({
  page,
}) => {
  await page.goto('./#board');
  page.on('dialog', (dialog) => dialog.accept());
  await page
    .getByRole('combobox', { name: '人数制', exact: true })
    .selectOption('F5S');
  await click(page, '表示するもの');
  const distance = page.getByRole('checkbox', {
    name: 'セットプレーの距離',
    exact: true,
  });
  const radius = page.getByRole('spinbutton', {
    name: '大会の規定に合わせた距離（m）',
    exact: true,
  });
  await expect(distance).toBeDisabled();
  await expect(radius).toHaveValue('');
  await radius.fill('4');
  await page
    .getByRole('group', { name: 'セットプレーの距離', exact: true })
    .getByRole('button', { name: '設定を反映する', exact: true })
    .click();
  await expect(distance).toBeEnabled();
  await distance.check();
  await close(page);
  await expect(page.locator('.board-notice')).toHaveText('端末に保存済み');
  await page.reload();
  await click(page, '表示するもの');
  await expect(radius).toHaveValue('4');
  await expect(distance).toBeChecked();
});
