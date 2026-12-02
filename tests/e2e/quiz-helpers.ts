// もんだいモードの E2E 用：画面に出ている seed から、同じ問題を作り直す。
// Playwright は JSON の import ができないため、人数制とフォーメーションはファイルから読む。
import { readFileSync } from 'node:fs';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import type {
  FormatId,
  PitchFormat,
  Point,
} from '../../src/domain/board/model';
import { defaultAppearance } from '../../src/domain/board/model';
import { passDefaults } from '../../src/domain/board/pass-lanes';
import { readFormation } from '../../src/domain/board/formations';
import { createViewport, toScreen } from '../../src/domain/board/viewport';
import type { QuizSetup } from '../../src/domain/quiz/generate';
import { generateQuiz } from '../../src/domain/quiz/generate';
import type { Quiz, QuizRule } from '../../src/domain/quiz/quiz';
import { quizText } from '../../src/i18n/quiz-ja';

const read = (path: string): unknown =>
  JSON.parse(readFileSync(new URL('../../' + path, import.meta.url), 'utf8'));
export function setupFor(id: FormatId): QuizSetup {
  const raw = read('src/data/formats/' + id + '.json') as Omit<
    PitchFormat,
    'id'
  >;
  const pitch = {
    ...raw,
    id,
    markings: { ...raw.markings, kind: id === 'F5' ? 'FUTSAL' : 'FOOTBALL' },
  } as PitchFormat;
  const formations = (read('src/data/formations/presets.json') as unknown[])
    .map((value) => readFormation(value))
    .filter((f) => f !== null && f.formatIds.includes(id))
    .map((f) => f!.points);
  return {
    pitch,
    formations,
    pass: passDefaults,
    appearance: defaultAppearance,
  };
}
export const categoryNames: Record<QuizRule['type'], string> = {
  PASS_GIVE: 'パスを だす',
  PASS_RECEIVE: 'パスを うける',
  IS_OFFSIDE: 'オフサイド',
  OFFSIDE_PASS: 'オフサイド',
  BLOCK_LANE: 'まもる',
  DEFEND: 'まもる',
  FIND_SPACE: 'スペース',
  RUN_SPACE: 'スペース',
};
export async function chooseFormat(page: Page, id: FormatId) {
  await page.getByLabel('人数制', { exact: true }).selectOption(id);
}
export async function startQuiz(
  page: Page,
  type: QuizRule['type'],
  format: FormatId = 'F8',
) {
  await page.goto('./#quiz');
  await chooseFormat(page, format);
  await page
    .locator('.quiz-category')
    .filter({
      has: page.locator('strong', {
        hasText: new RegExp('^' + categoryNames[type] + '$'),
      }),
    })
    .click();
  return currentQuiz(page);
}
// 画面に出ている問題（seed・人数制・種類）を読み、同じ問題を作る。
export async function currentQuiz(page: Page): Promise<Quiz> {
  const section = page.locator('.quiz-playing-page');
  await expect(section).toHaveAttribute('data-seed', /\d+/);
  const seed = Number(await section.getAttribute('data-seed'));
  const format = (await section.getAttribute('data-format')) as FormatId;
  const type = (await section.getAttribute('data-type')) as QuizRule['type'];
  const quiz = generateQuiz(type, setupFor(format), seed, quizText);
  if (!quiz) throw new Error('問題を作り直せません');
  await expect(page.locator('.quiz-prompt h3')).toHaveText(quiz.question);
  return quiz;
}
export async function screenPoint(page: Page, quiz: Quiz, p: Point) {
  const board = page.locator('.quiz-stage canvas.quiz-board');
  const box = (await board.boundingBox())!;
  // グラウンドの向きは、答えたあとは欄の形ではなく、画面が決めた向きを使う。
  const rotated = (await board.getAttribute('data-rotated')) === 'true';
  const s = toScreen(
    p,
    createViewport(
      box.width,
      box.height,
      quiz.scene.pitch.lengthM,
      quiz.scene.pitch.widthM,
      rotated,
    ),
  );
  return { x: box.x + s.x, y: box.y + s.y };
}
export async function dragOnQuiz(
  page: Page,
  quiz: Quiz,
  from: Point,
  to: Point,
) {
  const a = await screenPoint(page, quiz, from),
    b = await screenPoint(page, quiz, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
}
// パスを だす：パスの種類（コロコロ／フワッと）を選ぶ。
export async function choosePassType(page: Page, loft: boolean) {
  await page
    .getByRole('group', { name: 'パスの しゅるい' })
    .getByRole('button', { name: loft ? 'フワッと' : 'コロコロ', exact: true })
    .click();
}
export const piece = (quiz: Quiz, id: string) =>
  quiz.scene.pieces.find((p) => p.id === id)!;
