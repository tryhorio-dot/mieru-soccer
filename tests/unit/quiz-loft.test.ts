import { describe, expect, it } from 'vitest';
import type { BoardPiece } from '../../src/domain/board/model';
import { quizSetup } from '../../src/data/quiz-setup';
import {
  evaluatePass,
  evaluateReceive,
  giveCandidates,
  giveWeights,
  maxLoftM,
  reasons,
} from '../../src/domain/quiz/evaluate';
import { defendModel, evaluateDefend } from '../../src/domain/quiz/defend';
import { findAnswer, generateQuiz } from '../../src/domain/quiz/generate';
import { scoreAnswer } from '../../src/domain/quiz/score';
import { quizText } from '../../src/i18n/quiz-ja';

const pitch = quizSetup('F8').pitch; // 68 × 50、あおは右へ攻める
const player = (
  id: string,
  teamId: 'HOME' | 'AWAY',
  x: number,
  y: number,
): BoardPiece => ({ id, kind: 'PLAYER', teamId, label: id, x, y });
const scene = (pieces: BoardPiece[]) => ({
  pitch,
  homeAttacksRight: true,
  pieces: [
    player('gk', 'AWAY', 66, 25),
    player('hgk', 'HOME', 2, 25),
    ...pieces,
    { id: 'ball', kind: 'BALL', label: '', x: 21, y: 26 } as BoardPiece,
  ],
});

describe('浮き玉（フワッと）', () => {
  // a から b（14m 先）へのパスの通り道、a の 5m 前に相手 d がいる。
  const blocked = scene([
    player('a', 'HOME', 20, 25),
    player('b', 'HOME', 34, 25),
    player('d', 'AWAY', 25, 25),
  ]);
  it('通り道に相手がいても、フワッと なら頭の上を通る（コロコロは とられやすい）', () => {
    const ground = evaluatePass(blocked, 'a', { x: 34, y: 25 }, giveWeights);
    const loft = evaluatePass(
      blocked,
      'a',
      { x: 34, y: 25 },
      giveWeights,
      undefined,
      true,
    )!;
    expect(ground!.safety).toBeLessThan(0.4);
    expect(loft.loft).toBe(true);
    expect(loft.safety).toBeGreaterThan(0.5);
    expect(loft.safety).toBeGreaterThan(ground!.safety + 0.2);
    expect(reasons(loft).strengths).toContain('LOFT');
  });
  it('落ちる場所の近くに相手がいると、フワッと でも とられる', () => {
    const marked = scene([
      player('a', 'HOME', 20, 25),
      player('b', 'HOME', 36, 25),
      player('d', 'AWAY', 35, 26.5),
    ]);
    const loft = evaluatePass(
      marked,
      'a',
      { x: 36, y: 25 },
      giveWeights,
      undefined,
      true,
    )!;
    expect(loft.safety).toBeLessThan(0.3);
  });
  it('とどかない・近すぎる浮き玉は選べない', () => {
    expect(maxLoftM(pitch)).toBe(25);
    const far = scene([
      player('a', 'HOME', 10, 25),
      player('b', 'HOME', 40, 25),
    ]);
    expect(
      evaluatePass(far, 'a', { x: 40, y: 25 }, giveWeights, undefined, true),
    ).toBeNull();
    const near = scene([
      player('a', 'HOME', 20, 25),
      player('b', 'HOME', 24, 25),
    ]);
    expect(
      evaluatePass(near, 'a', { x: 24, y: 25 }, giveWeights, undefined, true),
    ).toBeNull();
  });
  it('パスを だす の候補には、コロコロ と フワッと の両方が入る', () => {
    const items = giveCandidates(blocked, 'a', undefined, true);
    expect(items.some((e) => e.loft)).toBe(true);
    expect(items.some((e) => !e.loft)).toBe(true);
  });
  it('パスを うける：フワッと ありなら、相手の頭ごしの場所も よくなる', () => {
    const without = evaluateReceive(blocked, 'a', 'b', { x: 34, y: 25 })!;
    const withLoft = evaluateReceive(
      blocked,
      'a',
      'b',
      { x: 34, y: 25 },
      undefined,
      true,
    )!;
    expect(withLoft.score).toBeGreaterThan(without.score);
    expect(withLoft.loft).toBe(true);
  });
  it('まもる：相手が フワッと を使えると、線に入るだけでは こわさが下がりにくい', () => {
    const s = scene([
      player('a', 'HOME', 20, 25),
      player('b', 'HOME', 34, 25),
      player('c', 'HOME', 20, 40),
      player('d', 'AWAY', 25, 33),
    ]);
    // b への線に入る。
    const lane = { x: 25, y: 25.5 };
    const ground = evaluateDefend(defendModel(s, 'a', 'd')!, lane);
    const loft = evaluateDefend(
      defendModel(s, 'a', 'd', undefined, true)!,
      lane,
    );
    expect(loft.score).toBeLessThan(ground.score);
  });
  it('パスを だす では、フワッと が ◎ になる問題も作る（どの人数制でも）', () => {
    for (const id of ['F5S', 'F8', 'F11'] as const) {
      let loft = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const quiz = generateQuiz('PASS_GIVE', quizSetup(id), seed, quizText);
        if (quiz && findAnswer(quiz)?.loft) loft++;
      }
      expect(loft).toBeGreaterThanOrEqual(10);
    }
  });
  it('作った問題でも、フワッと の あり・なし で採点できる', () => {
    for (const type of ['PASS_RECEIVE', 'DEFEND'] as const) {
      const quiz = generateQuiz(type, quizSetup('F8'), 3, quizText)!;
      const mover = quiz.scene.pieces.find(
        (p) => 'playerId' in quiz.rule && p.id === quiz.rule.playerId,
      )!;
      expect(scoreAnswer(quiz, mover, true)).not.toBeNull();
      expect(scoreAnswer(quiz, mover, false)).not.toBeNull();
    }
  });
});

describe('とられたときの きけん', () => {
  const at = (x: number) =>
    scene([
      player('a', 'HOME', x, 25),
      player('b', 'HOME', x + 12, 25),
      player('d', 'AWAY', x + 5, 25.5),
    ]);
  it('同じように とられやすい パスでも、自分のゴールに近いほど きけんが大きく、点が下がる', () => {
    const own = evaluatePass(at(8), 'a', { x: 20, y: 25 }, giveWeights)!;
    const far = evaluatePass(at(44), 'a', { x: 56, y: 25 }, giveWeights)!;
    expect(own.safety).toBeLessThan(0.5);
    expect(own.risk).toBeGreaterThan(far.risk + 0.2);
    expect(reasons(own).weaknesses).toContain('DANGER');
    expect(reasons(far).weaknesses).not.toContain('DANGER');
  });
  it('とおる パスは、きけんが小さい', () => {
    const open = scene([
      player('a', 'HOME', 8, 25),
      player('b', 'HOME', 20, 25),
      player('d', 'AWAY', 14, 45),
    ]);
    expect(
      evaluatePass(open, 'a', { x: 20, y: 25 }, giveWeights)!.risk,
    ).toBeLessThan(0.05);
  });
});
