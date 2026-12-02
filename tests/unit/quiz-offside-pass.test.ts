import { describe, expect, it } from 'vitest';
import { quizSetup } from '../../src/data/quiz-setup';
import { generateQuiz } from '../../src/domain/quiz/generate';
import {
  judgeQuiz,
  offsidePassFacts,
  quizTeams,
} from '../../src/domain/quiz/quiz';
import { answerMotion } from '../../src/domain/quiz/score';
import { quizText } from '../../src/i18n/quiz-ja';

describe('オフサイド（パスつき）', () => {
  for (const id of ['F8', 'F11'] as const)
    it(id + '：4つの場面がまざり、答えと解説の事実がそろう', () => {
      const kinds = new Set<string>();
      for (let seed = 1; seed <= 80; seed++) {
        const quiz = generateQuiz(
          'OFFSIDE_PASS',
          quizSetup(id),
          seed,
          quizText,
        )!;
        expect(quiz.rule.type).toBe('OFFSIDE_PASS');
        const f = offsidePassFacts(quiz)!;
        // 「なる」が正解なのは、受ける選手がパスの瞬間にオフサイドの位置にいたときだけ。
        expect(judgeQuiz(quiz, quiz.scene.pieces, { offside: f.offside })).toBe(
          true,
        );
        expect(
          judgeQuiz(quiz, quiz.scene.pieces, { offside: !f.offside }),
        ).toBe(false);
        if (f.level) expect(f.offside).toBe(false);
        kinds.add(
          f.offside
            ? 'RECEIVER'
            : f.others.length
              ? 'OTHER'
              : f.level
                ? 'LEVEL'
                : f.runs
                  ? 'RUN'
                  : 'ONSIDE',
        );
        expect(quizTeams(quiz)?.role).toBe('JUDGE');
        // 答えたあとの動き：ボールは パスの先で止まり、受ける選手が そこへ走る。
        const m = answerMotion(quiz, { x: 0, y: 0 })!;
        expect(m.at).toEqual(quiz.rule.type === 'OFFSIDE_PASS' && quiz.rule.to);
      }
      for (const k of ['RECEIVER', 'OTHER', 'RUN', 'LEVEL'])
        expect(kinds.has(k)).toBe(true);
    });
  it('5人制では作らない', () => {
    expect(
      generateQuiz('OFFSIDE_PASS', quizSetup('F5S'), 1, quizText),
    ).toBeNull();
  });
});
