import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { findAnswer, findSolution } from '../../src/domain/quiz/generate';
import { quizCandidates, rateAnswer } from '../../src/domain/quiz/score';
import {
  choosePassType,
  dragOnQuiz,
  piece,
  screenPoint,
  startQuiz,
} from './quiz-helpers';

// 鳴らそうとした音の記録（data-last-sound）で確かめる。実際に聞こえるかは実機で確かめる。
const last = (page: Page) =>
  page.evaluate(() => document.documentElement.dataset.lastSound ?? '');
const clearLast = (page: Page) =>
  page.evaluate(() => {
    delete document.documentElement.dataset.lastSound;
  });

test('ボタンで操作音が鳴り、どの画面でも音を消せて、次に開いても消えたまま', async ({
  page,
}) => {
  await page.goto('./');
  const off = page.getByRole('button', { name: 'おとを けす', exact: true });
  await expect(off).toBeVisible();
  await page.getByRole('button', { name: 'ホーム画面への追加方法' }).click();
  await expect.poll(() => last(page)).toBe('tap');
  await off.click();
  const on = page.getByRole('button', { name: 'おとを だす', exact: true });
  await expect(on).toBeVisible();
  await clearLast(page);
  await page.getByRole('link', { name: /^れんしゅう/ }).click();
  await expect(page).toHaveURL(/#quiz$/);
  expect(await last(page)).toBe('');
  // 端末に覚えるので、開き直しても消えたまま。
  await page.reload();
  await expect(on).toBeVisible();
  await on.click();
  await expect(off).toBeVisible();
});

test('もんだいは ◎○△ で ちがう効果音、コマを置くと置いた音', async ({
  page,
}) => {
  const quiz = await startQuiz(page, 'PASS_GIVE', 'F8');
  const tap = async (p: { x: number; y: number }) => {
    const s = await screenPoint(page, quiz, p);
    await page.mouse.click(s.x, s.y);
  };
  const graded = quizCandidates(quiz)
    .filter((c) => !c.offside)
    .map((c) => ({ c, r: rateAnswer(quiz, c.to)! }));
  await tap(graded.find((g) => g.r.rating === 'TRY')!.c.to);
  await expect.poll(() => last(page)).toBe('try');
  // ○ のうち 点が まんなかの ものを選ぶ（ふちに近いと、タップの1ピクセルの ずれで ◎ や △ になる）。
  const goods = graded
    .filter((g) => g.r.rating === 'GOOD')
    .sort((a, b) => a.r.points - b.r.points);
  const good = goods[Math.floor(goods.length / 2)];
  if (good) {
    await tap(good.c.to);
    await expect.poll(() => last(page)).toBe('good');
  }
  const best = findAnswer(quiz)!;
  await choosePassType(page, best.loft);
  await tap(best.point);
  await expect.poll(() => last(page)).toBe('great');
  // 「つぎの もんだい」などのボタンは操作音。
  await page.getByRole('button', { name: 'もういちど', exact: true }).click();
  await expect.poll(() => last(page)).toBe('tap');
  // パスを うける：コマを置くと置いた音、「これでどう？」は操作音ではなく結果の音。
  await page
    .getByRole('button', { name: 'しゅるいを えらぶ', exact: true })
    .click();
  const receive = await startQuiz(page, 'PASS_RECEIVE', 'F8');
  if (receive.rule.type !== 'PASS_RECEIVE') throw new Error('種類が違います');
  await dragOnQuiz(
    page,
    receive,
    piece(receive, receive.rule.playerId),
    findSolution(receive)!,
  );
  await expect.poll(() => last(page)).toBe('move');
  await page.getByRole('button', { name: 'これでどう？', exact: true }).click();
  await expect.poll(() => last(page)).toBe('great');
});
