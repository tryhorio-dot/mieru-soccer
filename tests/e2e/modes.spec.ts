import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { findSolution } from '../../src/domain/quiz/generate';
import { judgeQuiz, movableIds } from '../../src/domain/quiz/quiz';
import { chooseFormat, currentQuiz, dragOnQuiz, piece } from './quiz-helpers';
async function click(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click();
}
async function category(page: Page, name: string) {
  await page
    .locator('.quiz-category')
    .filter({
      has: page.locator('strong', { hasText: new RegExp('^' + name + '$') }),
    })
    .click();
}
const status = (page: Page) => page.locator('.quiz-session [role="status"]');

test('ホームで「フリーボード」と「れんしゅう」を選べ、れんしゅうは もんだいの種類から選ぶ', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
  const board = page.getByRole('link', { name: /^フリーボード/ });
  const quiz = page.getByRole('link', { name: /^れんしゅう/ });
  await expect(board).toHaveAttribute('href', '#board');
  await expect(quiz).toHaveAttribute('href', '#quiz');
  expect((await board.boundingBox())!.height).toBeGreaterThanOrEqual(56);
  await quiz.click();
  await expect(page).toHaveURL(/#quiz$/);
  await expect(page.locator('.brand')).toContainText('れんしゅう');
  await expect(page.locator('.quiz-category')).toHaveCount(5);
  // 種類を押すと、すぐにその種類の問題が出る。
  for (const [name, type] of [
    ['パスを だす', 'PASS_GIVE'],
    ['パスを うける', 'PASS_RECEIVE'],
    ['オフサイド', 'OFFSIDE_PASS'],
    ['まもる', 'DEFEND'],
    ['スペース', 'RUN_SPACE'],
  ]) {
    await category(page, name);
    await expect(page.locator('.quiz-playing-page')).toHaveAttribute(
      'data-type',
      type,
    );
    await expect(page.locator('.quiz-stage canvas.quiz-board')).toBeVisible();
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

test('場面があっても起動時はホームを出し、フリーボードで最後の場面を開く', async ({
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

test('もんだいモードで解いても、フリーボードのコマと場面は変わらない', async ({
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
  await page.getByRole('link', { name: /^れんしゅう/ }).click();
  await category(page, 'パスを うける');
  const quiz = await currentQuiz(page);
  await dragOnQuiz(
    page,
    quiz,
    piece(quiz, movableIds(quiz)[0]),
    findSolution(quiz)!,
  );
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

test('人数制を選ぶと、その人数制の場面で問題ができ、5人制はオフサイドを選べない', async ({
  page,
}) => {
  await page.goto('./#quiz');
  // ボードの人数制（はじめは8人制）が選ばれている。
  await expect(page.getByLabel('人数制', { exact: true })).toHaveValue('F8');
  for (const [format, players] of [
    ['F5S', 5],
    ['F8', 8],
    ['F11', 11],
  ] as const) {
    await chooseFormat(page, format);
    const offside = page
      .locator('.quiz-category')
      .filter({ has: page.locator('strong', { hasText: 'オフサイド' }) });
    if (format === 'F5S') {
      await expect(offside).toBeDisabled();
      await expect(offside).toContainText('5人制は オフサイドが ないよ');
    } else await expect(offside).toBeEnabled();
    await category(page, 'パスを うける');
    const quiz = await currentQuiz(page);
    expect(quiz.scene.pitch.id).toBe(format);
    expect(
      quiz.scene.pieces.filter(
        (p) => p.kind === 'PLAYER' && p.teamId === 'HOME',
      ),
    ).toHaveLength(players);
    await click(page, 'しゅるいを えらぶ');
  }
  // もんだいモードの人数制は、ボードの人数制を変えない。
  await page.goto('./#board');
  await expect(page.getByLabel('人数制', { exact: true })).toHaveValue('F8');
});

test('正解すると「つぎの もんだい」で、ちがう配置の問題が出る', async ({
  page,
}) => {
  await page.goto('./#quiz');
  await category(page, 'オフサイド');
  const first = await currentQuiz(page);
  const offside = judgeQuiz(first, first.scene.pieces, { offside: true });
  await page
    .getByRole('button', {
      name: offside ? 'オフサイドに なる' : 'オフサイドに ならない',
    })
    .click();
  await expect(status(page)).toHaveText('やったね！');
  await click(page, 'つぎの もんだい');
  await expect(status(page)).toBeEmpty();
  const next = await currentQuiz(page);
  expect(next.id).not.toBe(first.id);
  expect(next.scene.pieces).not.toEqual(first.scene.pieces);
});

test('フリーボードで作った問題が、もんだいモードの「この場面で作った問題」に出る', async ({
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
  await page.getByRole('link', { name: /^れんしゅう/ }).click();
  await expect(
    page.getByRole('heading', { name: 'この場面で作った問題' }),
  ).toBeVisible();
  const own = page.locator('.quiz-pick');
  await expect(own).toHaveCount(1);
  await expect(own).toContainText('わたしの オフサイド問題');
  await expect(own).toContainText('8人制');
  await own.click();
  await expect(
    page.getByRole('heading', { name: 'わたしの オフサイド問題' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'オフサイドの位置にいる' }).click();
  await expect(status(page)).not.toBeEmpty();
  if ((await status(page).textContent()) !== 'やったね！')
    await page
      .getByRole('button', { name: 'オフサイドの位置にいない' })
      .click();
  await expect(status(page)).toHaveText('やったね！');
  // 場面の問題が1つだけなので、つぎの問題はない。
  await expect(
    page.getByRole('button', { name: 'つぎの もんだい' }),
  ).toHaveCount(0);
  await click(page, 'しゅるいを えらぶ');
  await expect(page.locator('.quiz-category')).toHaveCount(5);
});
