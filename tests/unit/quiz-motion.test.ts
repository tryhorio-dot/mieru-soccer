import { describe, expect, it } from 'vitest';
import type { BoardPiece } from '../../src/domain/board/model';
import { quizSetup } from '../../src/data/quiz-setup';
import { planPass } from '../../src/domain/quiz/evaluate';
import { at, ballAt, passMotion } from '../../src/domain/quiz/motion';
import { generateQuiz } from '../../src/domain/quiz/generate';
import { answerMotion } from '../../src/domain/quiz/score';
import { quizText } from '../../src/i18n/quiz-ja';

const pitch = quizSetup('F8').pitch;
const player = (
  id: string,
  teamId: 'HOME' | 'AWAY',
  x: number,
  y: number,
): BoardPiece => ({ id, kind: 'PLAYER', teamId, label: id, x, y });
const scene = {
  pitch,
  homeAttacksRight: true,
  pieces: [
    player('gk', 'AWAY', 66, 25),
    player('hgk', 'HOME', 2, 25),
    player('a', 'HOME', 20, 25),
    player('b', 'HOME', 34, 25),
    player('d', 'AWAY', 25, 25),
    { id: 'ball', kind: 'BALL', label: '', x: 21, y: 26 } as BoardPiece,
  ],
};

describe('答えたあとの動き', () => {
  it('通り道に相手がいる コロコロ は、その相手に とられる', () => {
    const plan = planPass(scene, 'a', { x: 34, y: 25 })!;
    const m = passMotion(scene, plan);
    expect(m.outcome).toBe('CUT');
    expect(m.cutById).toBe('d');
    // ボールは、とられた場所で止まる。
    const end = ballAt(m, m.duration + 1);
    expect(Math.hypot(end.x - m.at.x, end.y - m.at.y)).toBeLessThan(1e-6);
    expect(m.at.x).toBeLessThan(34);
  });
  it('フワッと は相手の頭の上を こえて、受け手に とどく（まん中で高い）', () => {
    const plan = planPass(
      scene,
      'a',
      { x: 34, y: 25 },
      undefined,
      undefined,
      true,
    )!;
    const m = passMotion(scene, plan);
    expect(m.outcome).toBe('PASS');
    expect(m.at).toEqual({ x: 34, y: 25 });
    expect(ballAt(m, plan.ballTime / 2).h).toBeGreaterThan(0.8);
    expect(ballAt(m, plan.ballTime + 1).h).toBe(0);
    // 相手は、反応の時間のあとに走り出す。
    const d = m.tracks.find((tr) => tr.id === 'd')!;
    expect(at(d.keys, 0.1)).toEqual({ x: 25, y: 25 });
  });
  it('まもる・パスを うける は、動かした選手が先に走ってから ボールが動く', () => {
    for (const type of ['DEFEND', 'PASS_RECEIVE'] as const) {
      const quiz = generateQuiz(type, quizSetup('F8'), 4, quizText)!;
      const rule = quiz.rule;
      if (rule.type !== type) throw new Error('種類が違います');
      const start = quiz.scene.pieces.find((p) => p.id === rule.playerId)!;
      const to = { x: start.x + 3, y: start.y };
      const m = answerMotion(quiz, to)!;
      expect(m.kickAt).toBeGreaterThan(0);
      const track = m.tracks.find((tr) => tr.id === rule.playerId)!;
      expect(at(track.keys, 0)).toEqual({ x: start.x, y: start.y });
      const moved = at(track.keys, m.kickAt);
      expect(Math.hypot(moved.x - to.x, moved.y - to.y)).toBeLessThan(1e-6);
    }
  });
});
