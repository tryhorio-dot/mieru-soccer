import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { FormatId } from '../../src/domain/board/model';
import { giveCandidates } from '../../src/domain/quiz/evaluate';
import { newGame, tuningOf, worldAt } from '../../src/domain/tikitaka/game';
import type { Game } from '../../src/domain/tikitaka/game';
import { createViewport, toScreen } from '../../src/domain/board/viewport';
import { setupFor } from './quiz-helpers';

// 画面の seed と人数制から、同じプレーを作り直す。
async function current(page: Page): Promise<Game> {
  const section = page.locator('.tikitaka-page');
  await expect(section).toHaveAttribute('data-seed', /\d+/);
  const seed = Number(await section.getAttribute('data-seed'));
  const format = (await section.getAttribute('data-format')) as FormatId;
  const level = Number(await section.getAttribute('data-level'));
  for (let i = 0; i < 5; i++) {
    const g = newGame(setupFor(format), seed + i, level);
    if (g) return g;
  }
  throw new Error('作り直せません');
}
async function at(page: Page, g: Game, p: { x: number; y: number }) {
  const board = page.locator('.quiz-stage canvas.quiz-board');
  const box = (await board.boundingBox())!;
  const rotated = (await board.getAttribute('data-rotated')) === 'true';
  const s = toScreen(
    p,
    createViewport(
      box.width,
      box.height,
      g.pitch.lengthM,
      g.pitch.widthM,
      rotated,
    ),
  );
  return { x: box.x + s.x, y: box.y + s.y };
}
// 考えている時間で相手が うばいに来るので、テストの手順にかかる実時間で結果が変わらないよう、
// ページを開く前から時計を止めておき、必要なぶんだけ進める（読みこみが遅い環境でも同じ）。
async function pauseClock(page: Page) {
  await page.clock.install({ time: new Date('2026-12-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-01T00:00:01Z'));
}

test('ホームの「ティキタカ」から始め、パスを出すと 動きのあとに結果が出る', async ({
  page,
}) => {
  // 止めた時計を進める間も 毎こま描きなおすので、遅い環境では時間がかかる。
  test.slow();
  await pauseClock(page);
  await page.goto('./');
  await page.locator('a.mode-tikitaka').click();
  await expect(page).toHaveURL(/#tikitaka$/);
  // はじめは レベル1。まだ ひらいていない レベルは えらべない。
  await expect(
    page.getByRole('button', { name: 'レベル 1', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^レベル 2/ })).toBeDisabled();
  await expect(page.locator('.tikitaka-count')).toHaveText(
    'パス 0ほん つながった',
  );
  const g = await current(page);
  // いちばん点の高いパスを、その種類で出す。
  const best = giveCandidates(
    { pitch: g.pitch, pieces: g.pieces, homeAttacksRight: true },
    g.ownerId,
    undefined,
    true,
  )
    .filter((c) => !c.offside)
    .sort((a, b) => b.score - a.score)[0];
  await page
    .getByRole('button', {
      name: best.loft ? 'フワッと' : 'コロコロ',
      exact: true,
    })
    .click();
  const p = await at(page, g, best.to);
  await page.mouse.click(p.x, p.y);
  await expect(page.locator('.quiz-stage')).toHaveAttribute(
    'data-motion',
    'playing',
  );
  await page.clock.resume();
  const section = page.locator('.tikitaka-page');
  // 動きを見せ終わってから、つぎの手（または結果）になる。
  // 結果は場面による（とおる／とられる／オフサイド）。
  await expect(page.locator('.quiz-stage')).toHaveAttribute(
    'data-motion',
    'none',
    { timeout: 20000 },
  );
  const status = await section.getAttribute('data-status');
  expect(['PLAY', 'CLEAR', 'CUT', 'OFFSIDE', 'LIMIT']).toContain(status);
  if (status === 'PLAY') {
    await expect(section).toHaveAttribute('data-passes', '1');
    await expect(page.locator('.tikitaka-count')).toHaveText(
      'パス 1ほん つながった',
    );
  } else await expect(page.locator('.tikitaka-result')).toBeVisible();
});

test('考えている間、みんな動き、待ちすぎると ボールを うばわれる', async ({
  page,
}) => {
  // 止めた時計を進める間も 毎こま描きなおすので、遅い環境では時間がかかる。
  test.slow();
  await pauseClock(page);
  await page.goto('./#tikitaka');
  const g = await current(page);
  const shot = () =>
    page
      .locator('.quiz-stage canvas.quiz-board')
      .evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  // 向かう先がある（味方も相手も）。
  const team = (id: string) => g.pieces.find((p) => p.id === id)!.teamId;
  const ids = Object.keys(g.targets);
  expect(ids.some((id) => team(id) === 'HOME')).toBe(true);
  expect(ids.some((id) => team(id) === 'AWAY')).toBe(true);
  expect(worldAt(g, 3)).not.toEqual(g.pieces);
  const before = await shot();
  await page.clock.runFor(1500);
  await expect.poll(shot).not.toBe(before);
  // のこり少なくなると「はやく パス！」、うばう時間（レベル1は 20秒）で うばわれて おわり。
  const section = page.locator('.tikitaka-page');
  const { stealS } = tuningOf(g.level);
  await page.clock.runFor((stealS - 2) * 1000 - 1500);
  await expect(page.locator('.quiz-badge')).toHaveText(
    'はやく パス！ とられちゃう！',
  );
  await expect(section).toHaveAttribute('data-status', 'PLAY');
  await page.clock.runFor(2500);
  await expect(section).toHaveAttribute('data-status', 'STOLEN');
  await expect(page.locator('.tikitaka-result')).toContainText(
    'うばわれちゃった',
  );
  // おなじ ばめんで もういちど：はじめから（時間も もどる）。
  await page
    .getByRole('button', { name: 'おなじ ばめんで もういちど' })
    .click();
  await expect(section).toHaveAttribute('data-status', 'PLAY');
  await expect(page.locator('.tikitaka-result')).toHaveCount(0);
});
