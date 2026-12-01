import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createViewport, toScreen } from '../../src/domain/board/viewport';
async function click(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click();
}
async function category(page: Page, name: string) {
  await page
    .locator('.quiz-category')
    .filter({ has: page.locator('strong', { hasText: name }) })
    .click();
}
const status = (page: Page) => page.locator('.quiz-session [role="status"]');

test('ホームで「フリーボード」と「もんだい」を選べ、もんだいは4種類から選ぶ', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
  const board = page.getByRole('link', { name: /^フリーボード/ });
  const quiz = page.getByRole('link', { name: /^もんだい/ });
  await expect(board).toHaveAttribute('href', '#board');
  await expect(quiz).toHaveAttribute('href', '#quiz');
  expect((await board.boundingBox())!.height).toBeGreaterThanOrEqual(56);
  await quiz.click();
  await expect(page).toHaveURL(/#quiz$/);
  await expect(page.locator('.brand')).toContainText('もんだい');
  await expect(page.locator('.quiz-category')).toHaveCount(4);
  for (const name of ['パス', 'オフサイド', 'まもる', 'スペース']) {
    await category(page, name);
    await expect(
      page.getByRole('heading', { level: 1, name, exact: true }),
    ).toBeVisible();
    await expect(page.locator('.quiz-pick').first()).toBeVisible();
    await click(page, 'しゅるいを えらぶ');
  }
  // もんだいモードにはボードの道具を出さない。
  await expect(page.locator('.writing-palette')).toHaveCount(0);
  await page.getByRole('link', { name: '最初の画面に戻る' }).click();
  await expect(page).not.toHaveURL(/#quiz$/);
  await board.click();
  await expect(page).toHaveURL(/#board$/);
  await expect(
    page.getByRole('button', { name: 'ボール', exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('作品があっても起動時はホームを出し、フリーボードで最後の作品を開く', async ({
  page,
}) => {
  await page.goto('./#board');
  const player = page.getByRole('button', { name: 'あお 2ばん', exact: true });
  await player.focus();
  await player.press('ArrowRight');
  const moved = await player.boundingBox();
  await expect(page.locator('.board-notice')).toContainText('端末に保存済み');
  await page.goto('./');
  await page.reload();
  await expect(page.getByRole('link', { name: /^フリーボード/ })).toBeVisible();
  await expect(page).not.toHaveURL(/#board$/);
  await page.getByRole('link', { name: /^フリーボード/ }).click();
  await expect.poll(async () => (await player.boundingBox())?.x).toBe(moved?.x);
});

test('もんだいモードで解いても、フリーボードのコマと作品は変わらない', async ({
  page,
}) => {
  await page.goto('./#board');
  const player = page.getByRole('button', { name: 'あお 2ばん', exact: true });
  await player.focus();
  await player.press('ArrowDown');
  const before = await player.boundingBox();
  await expect(page.locator('.board-notice')).toContainText('端末に保存済み');
  const undo = page.getByRole('button', { name: '取り消す', exact: true });
  await expect(undo).toBeEnabled();
  await page.getByRole('link', { name: '最初の画面に戻る' }).click();
  await page.getByRole('link', { name: /^もんだい/ }).click();
  await category(page, 'パス');
  await page.locator('.quiz-pick').first().click();
  const box = (await page.locator('.quiz-stage canvas').boundingBox())!;
  const view = createViewport(box.width, box.height, 68, 50);
  const a = toScreen({ x: 30, y: 25 }, view),
    b = toScreen({ x: 20, y: 5 }, view);
  await page.mouse.move(box.x + a.x, box.y + a.y);
  await page.mouse.down();
  await page.mouse.move(box.x + b.x, box.y + b.y, { steps: 5 });
  await page.mouse.up();
  await click(page, 'これでどう？');
  await expect(status(page)).toHaveText('やったね！');
  await page.getByRole('link', { name: '最初の画面に戻る' }).click();
  await page.getByRole('link', { name: /^フリーボード/ }).click();
  await expect
    .poll(async () => (await player.boundingBox())?.y)
    .toBe(before?.y);
  await expect(page.locator('.board-notice')).toContainText('端末に保存済み');
  // 取り消すと、もんだいモードの前に行った移動が戻る（解答は履歴に入らない）。
  await undo.click();
  await expect
    .poll(async () => (await player.boundingBox())?.y)
    .not.toBe(before?.y);
});

test('フリーボードで作った問題が、もんだいモードの先頭に出て、つぎの問題へ進める', async ({
  page,
}) => {
  await page.goto('./#board');
  await click(page, '問題を作る・なおす');
  await click(page, 'いまのボードから作る');
  await page
    .getByLabel('クイズの種類', { exact: true })
    .selectOption('IS_OFFSIDE');
  await page
    .getByLabel('問いかけ', { exact: true })
    .fill('わたしの オフサイド問題');
  await click(page, '問題を保存');
  await click(page, 'ボードに戻る');
  await expect(page.locator('.board-notice')).toContainText('端末に保存済み');
  await page.getByRole('link', { name: '最初の画面に戻る' }).click();
  await page.getByRole('link', { name: /^もんだい/ }).click();
  await expect(
    page
      .locator('.quiz-category')
      .filter({ has: page.locator('strong', { hasText: 'オフサイド' }) }),
  ).toContainText('2もん');
  await category(page, 'オフサイド');
  const first = page.locator('.quiz-pick').first();
  await expect(first).toContainText('わたしの オフサイド問題');
  await expect(first).toContainText('この作品で作った問題');
  await first.click();
  await expect(
    page.getByRole('heading', { name: 'わたしの オフサイド問題' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'つぎの もんだい' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'オフサイドの位置にいる' }).click();
  await expect(status(page)).not.toBeEmpty();
  if ((await status(page).textContent()) !== 'やったね！')
    await page
      .getByRole('button', { name: 'オフサイドの位置にいない' })
      .click();
  await expect(status(page)).toHaveText('やったね！');
  await click(page, 'つぎの もんだい');
  await expect(
    page.getByRole('heading', { name: 'オフサイドの位置にいる？' }),
  ).toBeVisible();
  await expect(status(page)).toBeEmpty();
});
