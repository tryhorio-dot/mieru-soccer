import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { BoardDocument } from '../../src/domain/workspace/document';
import { findAnswer, findSolution } from '../../src/domain/quiz/generate';
import { quizCandidates } from '../../src/domain/quiz/score';
import { movableIds, offsidePassFacts } from '../../src/domain/quiz/quiz';
import type { Quiz } from '../../src/domain/quiz/quiz';
import {
  choosePassType,
  dragOnQuiz,
  piece,
  screenPoint,
  startQuiz,
} from './quiz-helpers';
async function click(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click();
}
// フリーボードの「問題を作る・なおす」を開く。
async function openMaker(page: Page) {
  await page.goto('./#board');
  await click(page, '問題を作る・なおす');
}
// 光の輪の中心が、その選手の位置にあること（点滅で大きさが変わっても中心は同じ）。
// ドット絵の選手は足もとから上に描くので、光の輪は 足もとの真上（絵の中心）にある。
async function expectAt(locator: Locator, p: { x: number; y: number }) {
  await expect
    .poll(async () => {
      const box = await locator.boundingBox();
      if (!box) return Infinity;
      const dx = Math.abs(box.x + box.width / 2 - p.x),
        up = p.y - (box.y + box.height / 2);
      // 横は同じ、縦は足もとより 10〜40px 上。
      return dx < 2 && up >= 10 && up <= 40 ? 0 : Math.max(dx, Math.abs(up));
    })
    .toBeLessThan(2);
}
// 攻める向きの矢印の角度（ラジアン）。
const arrowAngle = (page: Page) =>
  page
    .locator('.quiz-attack-arrow')
    .evaluate((e) => parseFloat((e as HTMLElement).style.rotate));
const status = (page: Page) => page.locator('.quiz-session [role="status"]');
const mover = (quiz: Quiz) => piece(quiz, movableIds(quiz)[0]);
const owner = (quiz: Quiz) =>
  piece(quiz, 'ownerId' in quiz.rule ? quiz.rule.ownerId : '');
const snapshot = (page: Page) =>
  page
    .locator('.quiz-stage canvas.quiz-board')
    .evaluate((c) => (c as HTMLCanvasElement).toDataURL());

for (const format of ['F8', 'F11'] as const)
  test(
    format + 'のパス問題は指定のコマだけ動き、ヒント・正解・やり直しが使える',
    async ({ page }) => {
      const quiz = await startQuiz(page, 'PASS_RECEIVE', format);
      await expect(page.locator('.writing-palette')).toHaveCount(0);
      await expect(page.locator('.quiz-stage .board-piece-target')).toHaveCount(
        1,
      );
      const solution = findSolution(quiz)!;
      // 子どものチームと、攻める向きを示す。
      await expect(page.locator('.quiz-team')).toHaveText(
        'きみは あおチーム（せめる）',
      );
      await expect(page.locator('.quiz-attack')).toContainText('あおが せめる');
      expect(await arrowAngle(page)).toBeCloseTo(0, 3);
      // 動かせる選手だけに、点滅する光の輪が付く。
      const glow = page.locator('.quiz-highlight');
      await expect(glow).toHaveCount(1);
      await expect(glow).toHaveCSS('animation-name', 'quiz-glow');
      await expectAt(glow, await screenPoint(page, quiz, mover(quiz)));
      const before = await snapshot(page);
      // パスを出す選手（固定のコマ）は動かない。
      await dragOnQuiz(page, quiz, owner(quiz), solution);
      await expect.poll(() => snapshot(page)).toBe(before);
      await click(page, 'これでどう？');
      await expect(status(page)).toContainText('おしい！');
      await dragOnQuiz(page, quiz, mover(quiz), solution);
      // 光の輪は、動かした選手についていく。
      await expectAt(glow, await screenPoint(page, quiz, solution));
      await click(page, 'これでどう？');
      await expect(status(page)).toHaveText('やったね！');
      // 正解したら点滅を止める。
      await expect(glow).toHaveClass(/quiz-highlight-done/);
      await expect(glow).toHaveCSS('animation-name', 'none');
      await click(page, 'もういちど');
      await click(page, 'これでどう？');
      await expect(status(page)).toContainText('おしい！');
      await page.screenshot({ path: `test-results/quiz-pass-${format}.png` });
    },
  );
test('パスを だす は、タップした先を ◎○△ で採点し、ほかの こたえ と点数を見せる', async ({
  page,
}) => {
  const quiz = await startQuiz(page, 'PASS_GIVE', 'F8');
  await expect(page.locator('.quiz-team')).toHaveText(
    'きみは あおチーム（せめる）',
  );
  // パスを出す選手が光る。動かせるコマはない。
  await expect(page.locator('.quiz-highlight')).toHaveCount(1);
  await expect(page.locator('.quiz-stage .board-piece-target')).toHaveCount(0);
  // はじめは コロコロ が選ばれている。
  await expect(
    page.getByRole('button', { name: 'コロコロ', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  const candidates = quizCandidates(quiz).filter(
    (c) => !c.offside && 'loft' in c && !c.loft,
  );
  const worst = candidates.sort((a, b) => a.score - b.score)[0];
  let p = await screenPoint(page, quiz, worst.to);
  await page.mouse.click(p.x, p.y);
  await expect(status(page)).toContainText('おしい！');
  await expect(page.locator('.quiz-explain')).toContainText('△');
  // ほかの こたえ（A〜C）を選ぶと、その解説が出る。
  const alts = page.locator('.quiz-alt-buttons button');
  expect(await alts.count()).toBeGreaterThanOrEqual(3);
  await alts.nth(1).click();
  await expect(alts.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.quiz-alt-explain')).toContainText('A：');
  // ◎ の答え（浮き玉の答えなら フワッと を選んでから）
  const best = findAnswer(quiz)!;
  await choosePassType(page, best.loft);
  p = await screenPoint(page, quiz, best.point);
  await page.mouse.click(p.x, p.y);
  await expect(status(page)).toHaveText('やったね！');
  await expect(page.locator('.quiz-explain')).toContainText('◎');
  // 答えたあと、ボールと人が動き、とおったか とられたかを見せる。
  const stage = page.locator('.quiz-stage');
  await expect(stage).toHaveAttribute('data-motion', 'playing');
  await expect(page.locator('.quiz-motion-label')).toHaveText(
    /とおった！|とられた！/,
    { timeout: 15000 },
  );
  await expect(stage).toHaveAttribute('data-motion', 'done', {
    timeout: 15000,
  });
  await click(page, 'うごきを もういちど みる');
  await expect(stage).toHaveAttribute('data-motion', 'playing');
  // 大人向けの表示を開くと、点数（いちばん良い選択肢が100点）が出る。
  // タップは画面の1ピクセル単位なので、◎の場所から わずかに ずれて 99点になることがある
  // （CI でまれに起きていた）。そのずれは ゆるす。
  await page.locator('.quiz-adult summary').click();
  await expect(page.locator('.quiz-adult table')).toContainText(/(?:100|99)点/);
  await expect(
    page.getByRole('button', { name: 'つぎの もんだい' }),
  ).toBeVisible();
});
test('パスを うける は、答えたあとに いい ばしょ マップ を出せる', async ({
  page,
}) => {
  const quiz = await startQuiz(page, 'PASS_RECEIVE', 'F8');
  await click(page, 'これでどう？');
  await expect(status(page)).toContainText('おしい！');
  const before = await snapshot(page);
  await page.getByLabel('いい ばしょ マップ').check();
  await expect.poll(() => snapshot(page)).not.toBe(before);
  // フワッと（浮き玉）を使うかを切りかえると、結果は消えて答え直せる。
  const loft = page.getByLabel('フワッと（うきだま）の パスも つかう');
  await expect(loft).not.toBeChecked();
  await loft.check();
  await expect(page.locator('.quiz-result')).toHaveCount(0);
  await click(page, 'これでどう？');
  await expect(page.locator('.quiz-result')).toHaveCount(1);
  await loft.uncheck();
  // 答えを動かすと結果は消え、もう一度答えられる。
  await dragOnQuiz(page, quiz, mover(quiz), findSolution(quiz)!);
  await expect(page.locator('.quiz-result')).toHaveCount(0);
  await click(page, 'これでどう？');
  await expect(status(page)).toHaveText('やったね！');
});
test('オフサイドは パスの矢印を見て答え、答えたあとに理由・ライン・動きを見せる', async ({
  page,
}) => {
  const quiz = await startQuiz(page, 'OFFSIDE_PASS', 'F8');
  if (quiz.rule.type !== 'OFFSIDE_PASS') throw new Error('種類が違います');
  const facts = offsidePassFacts(quiz)!;
  const right = facts.offside ? 'オフサイドに なる' : 'オフサイドに ならない';
  const wrong = facts.offside ? 'オフサイドに ならない' : 'オフサイドに なる';
  await expect(page.locator('.quiz-stage .board-piece-target')).toHaveCount(0);
  await expect(page.locator('.quiz-team')).toHaveText(
    'あおチームが せめているよ',
  );
  // パスを うける選手に光の輪が付く。
  await expectAt(
    page.locator('.quiz-highlight'),
    await screenPoint(page, quiz, piece(quiz, quiz.rule.playerId)),
  );
  await expect(page.locator('.quiz-prompt')).toContainText('パスを うける選手');
  const before = await snapshot(page);
  await click(page, wrong);
  await expect(status(page)).toContainText('おしい！');
  // オフサイドラインが出て、パスの動きを見せる。
  await expect.poll(() => snapshot(page)).not.toBe(before);
  await expect(page.locator('.quiz-stage')).toHaveAttribute(
    'data-motion',
    'done',
    { timeout: 15000 },
  );
  await expect(page.locator('.quiz-offside-explain')).toContainText(
    facts.offside
      ? 'だから オフサイド'
      : facts.others.length
        ? 'いちに いるだけでは はんそくに ならない'
        : facts.level
          ? 'おなじ ラインは セーフ'
          : 'オフサイドの いちに いなかった',
  );
  await expect(page.locator('.quiz-offside-explain')).toContainText('ほかにも');
  await click(page, right);
  await expect(status(page)).toHaveText('やったね！');
});
test('まもる は、守る選手を動かした場所を ◎○△ で採点し、ほかの こたえ と マップを見せる', async ({
  page,
}) => {
  const quiz = await startQuiz(page, 'DEFEND', 'F8');
  if (quiz.rule.type !== 'DEFEND') throw new Error('種類が違います');
  // まもる問題では、子どもは あかチーム。攻めているのは あお。
  await expect(page.locator('.quiz-team')).toHaveText(
    'きみは あかチーム（まもる）',
  );
  await expect(page.locator('.quiz-attack')).toContainText('あおが せめる');
  // ふさぐ パスは1本に決めない（いちばん いい 守る位置を探す）。
  await expect(page.locator('.quiz-target')).toHaveCount(0);
  await expect(page.locator('.quiz-highlight')).toHaveCount(1);
  // 動かさないと、こわさは下がらない。
  await click(page, 'これでどう？');
  await expect(status(page)).toContainText('おしい！');
  await expect(page.locator('.quiz-explain')).toContainText('△');
  const alts = page.locator('.quiz-alt-buttons button');
  expect(await alts.count()).toBeGreaterThanOrEqual(3);
  // いちばん良い場所（バランス ◎）は、ほかの こたえ に必ず入る。
  await expect(page.locator('.quiz-alt-buttons')).toContainText('バランス ◎');
  await expect(alts.nth(1)).toContainText(
    /ボールに よせる|だいじな パスを けす/,
  );
  await alts.nth(1).click();
  await expect(page.locator('.quiz-alt-explain')).toContainText('A：');
  const before = await snapshot(page);
  await page.getByLabel('いい ばしょ マップ').check();
  await expect.poll(() => snapshot(page)).not.toBe(before);
  // ◎ の場所へ動かす。
  await dragOnQuiz(page, quiz, mover(quiz), findSolution(quiz)!);
  await expect(page.locator('.quiz-result')).toHaveCount(0);
  await click(page, 'これでどう？');
  await expect(status(page)).toHaveText('やったね！');
  await expect(page.locator('.quiz-explain')).toContainText('◎');
  await page.locator('.quiz-adult summary').click();
  await expect(page.locator('.quiz-adult table')).toContainText('m うごく');
  await expect(page.locator('.quiz-factors')).toContainText('パスを けす');
});
test('フリーボードで作った「どこを守る？」は、これまでどおり パスをふさぐ問題として解ける', async ({
  page,
}) => {
  await openMaker(page);
  await click(page, 'いまのボードから作る');
  const kind = page.getByLabel('クイズの種類', { exact: true });
  // 採点つきの まもる は、まだフリーボードでは作れない。
  await expect(kind.locator('option[value="DEFEND"]')).toHaveCount(0);
  await kind.selectOption('BLOCK_LANE');
  await click(page, '問題を保存');
  const row = page
    .locator('.quiz-list > li')
    .filter({ hasText: 'どこを守る？' });
  await row.getByRole('button', { name: 'ためす', exact: true }).click();
  await expect(page.locator('.quiz-team')).toContainText('（まもる）');
  await expect(page.locator('.quiz-target')).toContainText('ふさぐ パス：');
  await click(page, 'これでどう？');
  await expect(status(page)).not.toBeEmpty();
  await expect(page.locator('.quiz-result')).toHaveCount(0);
});
test.describe('タッチ画面', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test('スペースは走りこむ場所をタップし、相手の守備範囲とマップで確かめる', async ({
    page,
  }) => {
    const quiz = await startQuiz(page, 'RUN_SPACE', 'F8');
    if (quiz.rule.type !== 'RUN_SPACE') throw new Error('種類が違います');
    await expect(page.locator('.quiz-team')).toHaveText(
      'きみは あおチーム（せめる）',
    );
    await expect(page.locator('.quiz-prompt')).toContainText('はしりこむ選手');
    // スマホ縦はグラウンドが回転するので、矢印も縦を向く。
    expect(
      Math.abs(Math.abs(await arrowAngle(page)) - Math.PI / 2),
    ).toBeLessThan(1e-3);
    // 走りこむ選手に光の輪が付く。
    await expectAt(
      page.locator('.quiz-highlight'),
      await screenPoint(page, quiz, piece(quiz, quiz.rule.playerId)),
    );
    // その場で待つのは ◎ ではない。
    const runner = piece(quiz, quiz.rule.playerId);
    let p = await screenPoint(page, quiz, runner);
    await page.touchscreen.tap(p.x, p.y);
    await expect(page.locator('.quiz-explain')).not.toContainText('◎');
    // ◎ の場所へ走りこむ。相手の守備範囲の円と、動きを見せる。
    const before = await snapshot(page);
    p = await screenPoint(page, quiz, findSolution(quiz)!);
    await page.touchscreen.tap(p.x, p.y);
    await expect(status(page)).toHaveText('やったね！');
    await expect(page.locator('.quiz-stage')).toHaveAttribute(
      'data-motion',
      'done',
      { timeout: 15000 },
    );
    await expect.poll(() => snapshot(page)).not.toBe(before);
    await page.getByLabel('いい ばしょ マップ').check();
    await expect(page.locator('.quiz-session')).toBeInViewport();
    await page.screenshot({ path: 'test-results/quiz-touch.png' });
  });
});
test('問題を作成・編集・保存し、場面ファイルとコピーの読み込みで保持する', async ({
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
  await click(page, '場面・保存・共有');
  await click(page, '場面ファイルを作る');
  const pending = page.waitForEvent('download');
  await click(page, 'ダウンロード');
  const file = await pending;
  const text = await readFile((await file.path())!, 'utf8');
  const doc = JSON.parse(text) as BoardDocument;
  expect(doc.content.quizzes).toHaveLength(1);
  expect(doc.content.quizzes[0].hint).toBe('あいてから はなれよう');
  const original = doc.content.pieces;
  await page
    .getByLabel('場面・バックアップを読み込む', { exact: true })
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
  const canvas = page.locator('.quiz-stage canvas.quiz-board');
  await canvas.focus();
  await canvas.press('ArrowLeft');
  await canvas.press('Enter');
  await expect(status(page)).not.toBeEmpty();
  await click(page, 'ボードに戻る');
  await click(page, '場面・保存・共有');
  await click(page, '場面ファイルを作る');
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
      const quiz = await startQuiz(page, 'PASS_RECEIVE', 'F8');
      const canvas = page.locator('.quiz-stage canvas.quiz-board'),
        start = await screenPoint(page, quiz, mover(quiz)),
        end = await screenPoint(page, quiz, findSolution(quiz)!);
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
  const quiz = await startQuiz(page, 'PASS_RECEIVE', 'F8');
  const solution = findSolution(quiz)!;
  const canvas = page.locator('.quiz-stage canvas.quiz-board'),
    start = await screenPoint(page, quiz, mover(quiz)),
    end = await screenPoint(page, quiz, solution);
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
  await dragOnQuiz(page, quiz, mover(quiz), solution);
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
  await page.locator('.quiz-stage canvas.quiz-board').focus();
  await page.locator('.quiz-stage canvas.quiz-board').press('Control+z');
  await click(page, 'ボードに戻る');
  await expect
    .poll(async () => (await player.boundingBox())?.x)
    .toBe(edited?.x);
});
