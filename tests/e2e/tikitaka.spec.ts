import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { FormatId } from '../../src/domain/board/model';
import { giveCandidates } from '../../src/domain/quiz/evaluate';
import { approachAt, newGame } from '../../src/domain/tikitaka/game';
import type { Game } from '../../src/domain/tikitaka/game';
import { createViewport, toScreen } from '../../src/domain/board/viewport';
import { setupFor } from './quiz-helpers';

// 画面の seed と人数制から、同じプレーを作り直す。
async function current(page: Page): Promise<Game> {
  const section = page.locator('.tikitaka-page');
  await expect(section).toHaveAttribute('data-seed', /\d+/);
  const seed = Number(await section.getAttribute('data-seed'));
  const format = (await section.getAttribute('data-format')) as FormatId;
  for (let i = 0; i < 5; i++) {
    const g = newGame(setupFor(format), seed + i);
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

test('ホームの「ティキタカ」から始め、パスを出すと 動きのあとに結果が出る', async ({
  page,
}) => {
  await page.goto('./');
  await page.locator('a.mode-tikitaka').click();
  await expect(page).toHaveURL(/#tikitaka$/);
  await expect(page.locator('.tikitaka-level')).toHaveText('レベル 1');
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
  const section = page.locator('.tikitaka-page');
  // 動きを見せ終わってから、つぎの手（または結果）になる。
  // 相手は考えている間に迫ってくるので、結果は タップした時刻による（とおる／とられる）。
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

test('考えている間に、相手が だんだん迫ってくる', async ({ page }) => {
  await page.goto('./#tikitaka');
  const g = await current(page);
  const shot = () =>
    page
      .locator('.quiz-stage canvas.quiz-board')
      .evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  // 迫る先がある場面だけ（ふつうは ある）。
  expect(Object.keys(g.approach).length).toBeGreaterThan(0);
  expect(approachAt(g, 60)).not.toEqual(g.pieces);
  const before = await shot();
  await page.waitForTimeout(1500);
  await expect.poll(shot).not.toBe(before);
});

test('味方は1人だけ動かせる（2人目を動かすと、1人目は もとにもどる）', async ({
  page,
}) => {
  await page.goto('./#tikitaka');
  const g = await current(page);
  const mates = g.pieces.filter(
    (p) =>
      p.kind === 'PLAYER' &&
      p.teamId === 'HOME' &&
      p.role !== 'GK' &&
      p.id !== g.ownerId,
  );
  const drag = async (
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) => {
    const a = await at(page, g, from),
      b = await at(page, g, to);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up();
  };
  // はなれた2人を選ぶ（1人目を動かした先が2人目に近いと、どちらをつかんだか あいまいになる）。
  const [m1, m2] = mates
    .flatMap((a, i) => mates.slice(i + 1).map((b) => [a, b] as const))
    .sort(
      ([a1, b1], [a2, b2]) =>
        Math.hypot(b2.x - a2.x, b2.y - a2.y) -
        Math.hypot(b1.x - a1.x, b1.y - a1.y),
    )[0];
  await drag(m1, { x: m1.x, y: Math.max(2, m1.y - 3) });
  await expect(page.locator('.tikitaka-message')).toContainText(
    'を うごかしたよ',
  );
  const label1 = (await page.locator('.tikitaka-message').textContent())!;
  await drag(m2, { x: m2.x, y: Math.max(2, m2.y - 3) });
  await expect(page.locator('.tikitaka-message')).not.toHaveText(label1);
});
