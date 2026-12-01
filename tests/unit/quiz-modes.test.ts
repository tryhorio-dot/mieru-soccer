import { describe, expect, it } from 'vitest';
import { sampleQuizzes } from '../../src/data/quiz-samples';
import { quizTypes, quizzesOfType } from '../../src/domain/quiz/quiz';
const [pass] = sampleQuizzes;
describe('もんだいモードの種類分け', () => {
  it('4種類すべてに入っている問題がある', () => {
    for (const type of quizTypes)
      expect(quizzesOfType(type, [], sampleQuizzes).length).toBeGreaterThan(0);
    expect(new Set(quizTypes).size).toBe(4);
  });
  it('作品の問題を先に並べ、ほかの種類は含めない', () => {
    const own = { ...pass, id: 'own-pass', question: '作品の問題' };
    const list = quizzesOfType('PASS_RECEIVE', [own], sampleQuizzes);
    expect(list[0]).toEqual({ quiz: own, own: true });
    expect(list.every(({ quiz }) => quiz.rule.type === 'PASS_RECEIVE')).toBe(
      true,
    );
    expect(quizzesOfType('IS_OFFSIDE', [own], []).length).toBe(0);
  });
  it('同じ id の問題は1回だけ出す', () => {
    const list = quizzesOfType('PASS_RECEIVE', [pass], sampleQuizzes);
    expect(list.filter(({ quiz }) => quiz.id === pass.id)).toEqual([
      { quiz: pass, own: true },
    ]);
  });
});
