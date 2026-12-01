import { describe, expect, it } from 'vitest';
import { sampleQuizzes } from '../fixtures/quiz-samples';
import { attackSign, quizTeams } from '../../src/domain/quiz/quiz';
import { generateQuiz } from '../../src/domain/quiz/generate';
import { quizSetup } from '../../src/data/quiz-setup';
import { quizText } from '../../src/i18n/quiz-ja';
const [pass, offside, block, space] = sampleQuizzes;
describe('解く子どものチーム', () => {
  it('パスは動かす選手のチームで攻める', () => {
    expect(quizTeams(pass)).toEqual({
      you: 'HOME',
      role: 'ATTACK',
      attacking: 'HOME',
    });
  });
  it('まもるは動かす選手のチームで守り、攻めるのはパスを出すチーム', () => {
    expect(quizTeams(block)).toEqual({
      you: 'AWAY',
      role: 'DEFEND',
      attacking: 'HOME',
    });
  });
  it('オフサイドは見て判断し、答える選手のチームが攻める', () => {
    expect(quizTeams(offside)).toEqual({
      you: null,
      role: 'JUDGE',
      attacking: 'HOME',
    });
  });
  it('スペースは探すチーム', () => {
    expect(quizTeams(space)).toEqual({
      you: 'HOME',
      role: 'SPACE',
      attacking: 'HOME',
    });
  });
  it('作った問題でも、まもるの子どもはあかチーム', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const quiz = generateQuiz('BLOCK_LANE', quizSetup('F8'), seed, quizText)!;
      expect(quizTeams(quiz)?.you).toBe('AWAY');
    }
  });
  it('攻める向き', () => {
    expect(attackSign('HOME', true)).toBe(1);
    expect(attackSign('AWAY', true)).toBe(-1);
    expect(attackSign('HOME', false)).toBe(-1);
    expect(attackSign('AWAY', false)).toBe(1);
  });
});
