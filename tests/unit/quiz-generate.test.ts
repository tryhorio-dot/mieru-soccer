import { describe, expect, it } from 'vitest';
import { quizFormatIds, quizSetup } from '../../src/data/quiz-setup';
import { quizText } from '../../src/i18n/quiz-ja';
import { isCorrect, scoreAnswer } from '../../src/domain/quiz/score';
import {
  ballClear,
  canGenerate,
  findAnswer,
  findSolution,
  generateQuiz,
  minGapM,
  seededRng,
  spaced,
} from '../../src/domain/quiz/generate';
import {
  judgeQuiz,
  movableIds,
  quizTypes,
  validQuiz,
} from '../../src/domain/quiz/quiz';
import { onPitch } from '../../src/domain/board/overlays';

const seeds = Array.from({ length: 100 }, (_, i) => i + 1);

describe('乱数', () => {
  it('同じ seed からは同じ数が出る', () => {
    const a = seededRng(7),
      b = seededRng(7);
    const xs = Array.from({ length: 5 }, () => a());
    expect(Array.from({ length: 5 }, () => b())).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });
});

for (const formatId of quizFormatIds) {
  const setup = quizSetup(formatId);
  describe(formatId + 'の問題づくり', () => {
    it('5人制はオフサイドの問題を作らない（ほかは作る）', () => {
      expect(canGenerate('IS_OFFSIDE', setup.pitch)).toBe(formatId !== 'F5S');
      if (formatId === 'F5S')
        expect(generateQuiz('IS_OFFSIDE', setup, 1, quizText)).toBeNull();
    });
    // BLOCK_LANE（線をふさぐ）は、もんだいモードのカードからは外したが、作る関数は残している。
    for (const type of [
      ...quizTypes,
      'BLOCK_LANE',
      'IS_OFFSIDE',
      'FIND_SPACE',
    ] as const) {
      if (!canGenerate(type, setup.pitch)) continue;
      it(type + '：ほぼ必ず作れ、正しく、解けて、はじめは正解でない', () => {
        let made = 0,
          offside = 0;
        const started = performance.now();
        let slowest = 0;
        for (const seed of seeds) {
          const t0 = performance.now();
          const quiz = generateQuiz(type, setup, seed, quizText);
          slowest = Math.max(slowest, performance.now() - t0);
          if (!quiz) continue;
          made++;
          expect(validQuiz(quiz)).toBe(true);
          expect(quiz.scene.pitch.id).toBe(formatId);
          const players = quiz.scene.pieces.filter((p) => p.kind === 'PLAYER');
          expect(players).toHaveLength(setup.pitch.players * 2);
          expect(players.every((p) => onPitch(p, setup.pitch))).toBe(true);
          expect(spaced(quiz.scene.pieces, setup.pitch)).toBe(true);
          expect(ballClear(quiz.scene.pieces, setup.pitch)).toBe(true);
          if (type === 'IS_OFFSIDE' || type === 'OFFSIDE_PASS') {
            if (judgeQuiz(quiz, quiz.scene.pieces, { offside: true }))
              offside++;
            continue;
          }
          if (type === 'FIND_SPACE') {
            const point = findSolution(quiz)!;
            expect(judgeQuiz(quiz, quiz.scene.pieces, { point })).toBe(true);
            continue;
          }
          if (type === 'RUN_SPACE') {
            // スペース：走りこむ場所をタップして答える。その場で待つのは ◎ でない。
            if (quiz.rule.type !== 'RUN_SPACE') throw new Error('種類');
            const runnerId = quiz.rule.playerId;
            const runner = quiz.scene.pieces.find((p) => p.id === runnerId)!;
            const { point } = findAnswer(quiz)!;
            expect(isCorrect(quiz, quiz.scene.pieces, { point })).toBe(true);
            expect(
              isCorrect(quiz, quiz.scene.pieces, {
                point: { x: runner.x, y: runner.y },
              }),
            ).toBe(false);
            expect(
              Math.hypot(point.x - runner.x, point.y - runner.y),
            ).toBeGreaterThanOrEqual(2);
            const result = scoreAnswer(quiz, point)!;
            expect(
              result.alternatives.filter((a) => a.points >= 60).length,
            ).toBeGreaterThanOrEqual(2);
            continue;
          }
          if (type === 'PASS_GIVE') {
            // パスを だす：◎ の答えがあり、◎○ の「ほかの こたえ」が2つ以上ある。
            // 答えには パスの種類（コロコロ／フワッと）もつく。
            const { point, loft } = findAnswer(quiz)!;
            expect(point).not.toBeNull();
            expect(isCorrect(quiz, quiz.scene.pieces, { point, loft })).toBe(
              true,
            );
            const result = scoreAnswer(quiz, point, loft)!;
            expect(
              result.alternatives.filter((a) => a.points >= 60).length,
            ).toBeGreaterThanOrEqual(2);
            continue;
          }
          // パスを うける・まもる：はじめの位置では正解でなく、届く範囲に答えがある。
          expect(isCorrect(quiz, quiz.scene.pieces)).toBe(false);
          const point = findSolution(quiz)!;
          expect(point).not.toBeNull();
          const id = movableIds(quiz)[0];
          const moved = quiz.scene.pieces.map((p) =>
            p.id === id ? { ...p, ...point } : p,
          );
          expect(isCorrect(quiz, moved)).toBe(true);
          // 少しずれても正解のまま（指で置く位置の誤差に強い答え）。
          for (const [dx, dy] of [
            [0.5, 0.5],
            [-0.5, -0.5],
            [0.5, -0.5],
            [-0.5, 0],
          ])
            expect(
              isCorrect(
                quiz,
                quiz.scene.pieces.map((p) =>
                  p.id === id ? { ...p, x: point.x + dx, y: point.y + dy } : p,
                ),
              ),
            ).toBe(true);
          const others = moved.filter(
            (p) => p.kind === 'PLAYER' && p.id !== id,
          );
          // うける・まもる位置は、ほかの選手と 2m 以上はなれる（ふさぐ問題はコマの間隔）。
          expect(
            Math.min(
              ...others.map((p) => Math.hypot(p.x - point.x, p.y - point.y)),
            ),
          ).toBeGreaterThanOrEqual(
            (type === 'BLOCK_LANE' ? minGapM(setup.pitch) : 2) - 1e-9,
          );
        }
        expect(made).toBeGreaterThanOrEqual(98);
        if (type === 'IS_OFFSIDE' || type === 'OFFSIDE_PASS') {
          expect(offside).toBeGreaterThan(20);
          expect(made - offside).toBeGreaterThan(20);
        }
        // Duet でタップしてすぐ出るよう、1問あたりの時間を抑える（PC の目安）。
        expect(slowest).toBeLessThan(250);
        expect((performance.now() - started) / seeds.length).toBeLessThan(60);
      });
    }
    it('同じ seed なら同じ問題、ちがう seed ならちがう問題', () => {
      const a = generateQuiz('PASS_RECEIVE', setup, 42, quizText)!;
      const b = generateQuiz('PASS_RECEIVE', setup, 42, quizText)!;
      const c = generateQuiz('PASS_RECEIVE', setup, 43, quizText)!;
      expect(b).toEqual(a);
      expect(c.scene.pieces).not.toEqual(a.scene.pieces);
    });
  });
}
describe('空きスペースの問題の言葉', () => {
  it('どちらのチームの問題かを問いかけに入れる', () => {
    const setup = quizSetup('F8');
    const teams = new Set<string>();
    for (const seed of seeds.slice(0, 40)) {
      const quiz = generateQuiz('FIND_SPACE', setup, seed, quizText)!;
      if (quiz.rule.type !== 'FIND_SPACE') throw new Error('種類が違います');
      teams.add(quiz.rule.teamId);
      expect(quiz.question).toContain(
        quiz.rule.teamId === 'HOME' ? 'あお' : 'あか',
      );
    }
    expect(teams.size).toBe(2);
  });
});
