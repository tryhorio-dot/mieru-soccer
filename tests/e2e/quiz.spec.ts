import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createViewport, toScreen } from '../../src/domain/board/viewport';
import { readFile } from 'node:fs/promises';
import type { BoardDocument } from '../../src/domain/workspace/document';
async function click(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click();
}
// もんだいモード（ホームの「もんだい」）を開く。
async function open(page: Page) {
  await page.goto('./#quiz');
}
// フリーボードの「問題を作る・なおす」を開く。
async function openMaker(page: Page) {
  await page.goto('./#board');
  await click(page, '問題を作る・なおす');
}
const categories: Record<string, string> = {
  'パスをもらえる場所はどこ？': 'パス',
  'オフサイドの位置にいる？': 'オフサイド',
  'どこを守る？': 'まもる',
  '空いているスペースはどこ？': 'スペース',
};
async function sample(page: Page, title: string) {
  await page
    .locator('.quiz-category')
    .filter({
      has: page.locator('strong', { hasText: categories[title] }),
    })
    .click();
  await page.locator('.quiz-pick').filter({ hasText: title }).first().click();
}
async function position(page: Page, x: number, y: number) {
  const box = (await page.locator('.quiz-stage canvas').boundingBox())!;
  const p = toScreen({ x, y }, createViewport(box.width, box.height, 68, 50));
  return { x: box.x + p.x, y: box.y + p.y };
}
async function drag(
  page: Page,
  x: number,
  y: number,
  nextX: number,
  nextY: number,
) {
  const a = await position(page, x, y),
    b = await position(page, nextX, nextY);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
}
const status = (page: Page) => page.locator('.quiz-session [role="status"]');
test('パス問題は指定のコマだけ動き、ヒント・正解・やり直しが使える', async ({
  page,
}) => {
  await open(page);
  await sample(page, 'パスをもらえる場所はどこ？');
  await expect(page.locator('.writing-palette')).toHaveCount(0);
  await expect(page.locator('.quiz-stage .board-piece-target')).toHaveCount(1);
  const canvas = page.locator('.quiz-stage canvas');
  const before = await canvas.evaluate((c) =>
    (c as HTMLCanvasElement).toDataURL(),
  );
  await drag(page, 20, 25, 20, 5);
  await expect
    .poll(() => canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL()))
    .toBe(before);
  await click(page, 'これでどう？');
  await expect(status(page)).toContainText('おしい！');
  await drag(page, 30, 25, 20, 5);
  await click(page, 'これでどう？');
  await expect(status(page)).toHaveText('やったね！');
  await click(page, 'もういちど');
  await click(page, 'これでどう？');
  await expect(status(page)).toContainText('おしい！');
  await page.screenshot({ path: 'test-results/quiz-pass.png' });
});
test('オフサイドは位置を回答し、回答後に理由とラインを見せる', async ({
  page,
}) => {
  await open(page);
  await sample(page, 'オフサイドの位置にいる？');
  await expect(page.locator('.quiz-stage .board-piece-target')).toHaveCount(0);
  const canvas = page.locator('.quiz-stage canvas'),
    before = await canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  await click(page, 'オフサイドの位置にいない');
  await expect(status(page)).toContainText('おしい！');
  await expect
    .poll(() => canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL()))
    .not.toBe(before);
  await expect(
    page.getByText('位置にいるだけでは反則にならないよ。', { exact: false }),
  ).toBeVisible();
  await click(page, 'オフサイドの位置にいる');
  await expect(status(page)).toHaveText('やったね！');
});
test('守る問題は指定選手で相手のパスをふさぐ', async ({ page }) => {
  await open(page);
  await sample(page, 'どこを守る？');
  await click(page, 'これでどう？');
  await expect(status(page)).toContainText('おしい！');
  await drag(page, 20, 12, 20, 25);
  await click(page, 'これでどう？');
  await expect(status(page)).toHaveText('やったね！');
});
test.describe('タッチ画面', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test('空きスペースはタップして陣地を確かめ、何度でも答えられる', async ({
    page,
  }) => {
    await open(page);
    await sample(page, '空いているスペースはどこ？');
    let p = await position(page, 20, 25);
    await page.touchscreen.tap(p.x, p.y);
    await expect(status(page)).toContainText('おしい！');
    p = await position(page, 5, 5);
    await page.touchscreen.tap(p.x, p.y);
    await expect(status(page)).toHaveText('やったね！');
    await expect(page.locator('.quiz-session')).toBeInViewport();
    await page.screenshot({ path: 'test-results/quiz-touch.png' });
  });
});
test('問題を作成・編集・保存し、作品ファイルとコピーの読み込みで保持する', async ({
  page,
  context,
}) => {
  await openMaker(page);
  await click(page, 'いまのボードから作る');
  await page
    .getByLabel('クイズの種類', { exact: true })
    .selectOption('FIND_SPACE');
  await page
    .getByLabel('問いかけ', { exact: true })
    .fill('ひろい場所を見つけよう');
  await page.getByLabel('相手から離れる距離（m）', { exact: true }).fill('4');
  await click(page, '問題を保存');
  let row = page
    .locator('.quiz-list > li')
    .filter({ hasText: 'ひろい場所を見つけよう' });
  await row.getByRole('button', { name: '問題を編集', exact: true }).click();
  await page
    .getByLabel('ヒント', { exact: true })
    .fill('あいてから はなれよう');
  await click(page, '問題を保存');
  await click(page, 'ボードに戻る');
  await expect(page.locator('.board-notice')).toContainText('端末に保存済み');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await click(page, '問題を作る・なおす');
  row = page
    .locator('.quiz-list > li')
    .filter({ hasText: 'ひろい場所を見つけよう' });
  await expect(row).toBeVisible();
  await click(page, 'ボードに戻る');
  await click(page, '作品・保存・共有');
  await click(page, '作品ファイルを作る');
  const pending = page.waitForEvent('download');
  await click(page, 'ダウンロード');
  const file = await pending;
  const text = await readFile((await file.path())!, 'utf8');
  const doc = JSON.parse(text) as BoardDocument;
  expect(doc.content.quizzes).toHaveLength(1);
  expect(doc.content.quizzes[0].hint).toBe('あいてから はなれよう');
  const original = doc.content.pieces;
  await page
    .getByLabel('作品・バックアップを読み込む', { exact: true })
    .setInputFiles({
      name: 'quiz.tacboard',
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    });
  await expect(page.locator('.workspace-dialog')).not.toBeVisible();
  await click(page, '問題を作る・なおす');
  row = page
    .locator('.quiz-list > li')
    .filter({ hasText: 'ひろい場所を見つけよう' });
  await row.getByRole('button', { name: 'ためす', exact: true }).click();
  const canvas = page.locator('.quiz-stage canvas');
  await canvas.focus();
  await canvas.press('ArrowLeft');
  await canvas.press('Enter');
  await expect(status(page)).not.toBeEmpty();
  await click(page, 'ボードに戻る');
  await click(page, '作品・保存・共有');
  await click(page, '作品ファイルを作る');
  const next = page.waitForEvent('download');
  await click(page, 'ダウンロード');
  const output = await next;
  const after = JSON.parse(
    await readFile((await output.path())!, 'utf8'),
  ) as BoardDocument;
  expect(after.content.pieces).toEqual(original);
  expect(after.content.quizzes).toEqual(doc.content.quizzes);
});

for (const pointerType of ['touch', 'pen']) {
  test(
    pointerType +
      'でクイズのコマを動かし、離れ際に筆圧や接触面積が変わっても移動を確定する',
    async ({ page }) => {
      await open(page);
      await sample(page, 'パスをもらえる場所はどこ？');
      const canvas = page.locator('.quiz-stage canvas'),
        start = await position(page, 30, 25),
        end = await position(page, 20, 5);
      const input = (type: string, p: { x: number; y: number }, extra = {}) =>
        canvas.dispatchEvent(type, {
          pointerId: 31,
          pointerType,
          button: 0,
          buttons: 1,
          pressure: 0.5,
          width: 10,
          height: 10,
          clientX: p.x,
          clientY: p.y,
          ...extra,
        });
      await input('pointerdown', start);
      await input('pointermove', end, { width: 45, height: 38 });
      await input('pointerup', end, {
        pressure: 0,
        buttons: 0,
        width: 1,
        height: 1,
      });
      await click(page, 'これでどう？');
      await expect(status(page)).toHaveText('やったね！');
    },
  );
}
test('キャンセルと2本指でクイズの途中の移動を確定せず、その後も操作できる', async ({
  page,
}) => {
  await open(page);
  await sample(page, 'パスをもらえる場所はどこ？');
  const canvas = page.locator('.quiz-stage canvas'),
    start = await position(page, 30, 25),
    end = await position(page, 20, 5);
  const input = (type: string, id: number, p: { x: number; y: number }) =>
    canvas.dispatchEvent(type, {
      pointerId: id,
      pointerType: 'touch',
      buttons: type === 'pointerup' ? 0 : 1,
      clientX: p.x,
      clientY: p.y,
    });
  await input('pointerdown', 1, start);
  await input('pointermove', 1, end);
  await input('pointercancel', 1, end);
  await click(page, 'これでどう？');
  await expect(status(page)).toContainText('おしい！');
  await input('pointerdown', 1, start);
  await input('pointermove', 1, end);
  await input('pointerdown', 2, start);
  await input('pointerup', 2, start);
  await input('pointerup', 1, end);
  await click(page, 'これでどう？');
  await expect(status(page)).toContainText('おしい！');
  await drag(page, 30, 25, 20, 5);
  await click(page, 'これでどう？');
  await expect(status(page)).toHaveText('やったね！');
});

test('クイズ中の取り消しキーが元のボードを変更しない', async ({ page }) => {
  await page.goto('./#board');
  const player = page.getByRole('button', { name: 'あお 2ばん', exact: true });
  await player.focus();
  await player.press('ArrowRight');
  const edited = await player.boundingBox();
  await click(page, '問題を作る・なおす');
  await click(page, 'いまのボードから作る');
  await click(page, '保存して試す');
  await page.locator('.quiz-stage canvas').focus();
  await page.locator('.quiz-stage canvas').press('Control+z');
  await click(page, 'ボードに戻る');
  await expect
    .poll(async () => (await player.boundingBox())?.x)
    .toBe(edited?.x);
});
