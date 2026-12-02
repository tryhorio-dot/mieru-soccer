import { test, expect } from '@playwright/test';
import { findAnswer } from '../../src/domain/quiz/generate';
import { choosePassType, screenPoint, startQuiz } from './quiz-helpers';

const panel = (page: import('@playwright/test').Page) =>
  page.locator('.progress-panel');

test('もんだいの最初の答えを記録し、ティキタカのレベルの進みぐあいを見せる', async ({
  page,
}) => {
  await page.goto('./#quiz');
  await expect(panel(page)).toContainText('いまは レベル 1 まで あそべるよ');
  await expect(panel(page)).toContainText('レベル 2 まで あと：');
  const give = panel(page).locator('[data-skill="GIVE"]');
  await expect(give).toContainText('あと 5もん とこう');
  // パスを だす を ◎ で答える。やり直した答えは数えない。
  const quiz = await startQuiz(page, 'PASS_GIVE', 'F8');
  const best = findAnswer(quiz)!;
  await choosePassType(page, best.loft);
  const p = await screenPoint(page, quiz, best.point);
  await page.mouse.click(p.x, p.y);
  await expect(page.locator('.quiz-explain')).toContainText('◎');
  await page.mouse.click(p.x, p.y);
  await page
    .getByRole('button', { name: 'しゅるいを えらぶ', exact: true })
    .click();
  await expect(give).toContainText('あと 4もん とこう');
  await expect(give.locator('.progress-dots')).toHaveText('●○○○○');
  // 端末に記録するので、開き直しても残る。
  await page.reload();
  await expect(give).toContainText('あと 4もん とこう');
});

test('大人向けに、すべてのレベルを解除できる（開き直しても続く）', async ({
  page,
}) => {
  await page.goto('./#quiz');
  await panel(page).locator('summary').click();
  await page.getByLabel('すべての レベルを 解除する').check();
  await expect(panel(page)).toContainText('ぜんぶの レベルで あそべるよ！');
  await page.reload();
  await expect(panel(page)).toContainText('ぜんぶの レベルで あそべるよ！');
  await panel(page).locator('summary').click();
  await page.getByLabel('すべての レベルを 解除する').uncheck();
  await expect(panel(page)).toContainText('いまは レベル 1 まで あそべるよ');
});
