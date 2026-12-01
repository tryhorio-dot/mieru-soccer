import { describe, expect, it } from 'vitest';
import type { BoardPiece } from '../../src/domain/board/model';
import { quizSetup } from '../../src/data/quiz-setup';
import {
  alternatives,
  defenderTime,
  evaluatePass,
  evaluateReceive,
  fieldValue,
  giveCandidates,
  giveWeights,
  grade,
  kidPhysics,
  reasons,
} from '../../src/domain/quiz/evaluate';

const pitch = quizSetup('F8').pitch; // 68 × 50
const player = (
  id: string,
  teamId: 'HOME' | 'AWAY',
  x: number,
  y: number,
): BoardPiece => ({ id, kind: 'PLAYER', teamId, label: id, x, y });
// 相手のGK（右のゴール前）を必ず置き、オフサイドの判定を実際に近づける。
const scene = (pieces: BoardPiece[]) => ({
  pitch,
  homeAttacksRight: true,
  pieces: [
    player('gk', 'AWAY', 66, 25),
    ...pieces,
    { id: 'ball', kind: 'BALL', label: '', x: 21, y: 25 } as BoardPiece,
  ],
});

describe('評価エンジン', () => {
  it('相手が着く時間は、反応＋走る（足が届く分は走らない）', () => {
    expect(
      defenderTime({ x: 0, y: 0 }, { x: 1, y: 0 }, kidPhysics),
    ).toBeCloseTo(0.4);
    expect(
      defenderTime({ x: 0, y: 0 }, { x: 6.5, y: 0 }, kidPhysics),
    ).toBeCloseTo(1.4);
  });
  it('場所の価値は、相手ゴールに近く、中央ほど高い', () => {
    const v = (x: number, y: number) => fieldValue({ x, y }, pitch, true);
    expect(v(60, 25)).toBeGreaterThan(v(30, 25));
    expect(v(60, 25)).toBeGreaterThan(v(60, 2));
    expect(fieldValue({ x: 60, y: 25 }, pitch, false)).toBeLessThan(v(60, 25));
  });
  it('相手が通り道にいるパスは、とおる かくりつ が下がる', () => {
    const open = scene([
      player('a', 'HOME', 20, 25),
      player('b', 'HOME', 33, 25),
      player('d', 'AWAY', 28, 40),
    ]);
    const blocked = scene([
      player('a', 'HOME', 20, 25),
      player('b', 'HOME', 33, 25),
      player('d', 'AWAY', 28, 25.5),
    ]);
    const e1 = evaluatePass(open, 'a', { x: 33, y: 25 }, giveWeights)!;
    const e2 = evaluatePass(blocked, 'a', { x: 33, y: 25 }, giveWeights)!;
    expect(e1.receiverId).toBe('b');
    expect(e1.through).toBe(false);
    expect(e1.safety).toBeGreaterThan(0.8);
    expect(e2.safety).toBeLessThan(0.3);
    expect(reasons(e2).weaknesses).toContain('RISKY');
  });
  it('オフサイドの位置にいる味方へのパスは 0 点で、理由はオフサイド', () => {
    const s = scene([
      player('a', 'HOME', 30, 25),
      player('b', 'HOME', 60, 25),
      player('d1', 'AWAY', 50, 20),
    ]);
    const e = evaluatePass(s, 'a', { x: 60, y: 25 }, giveWeights)!;
    expect(e.offside).toBe(true);
    expect(e.score).toBe(0);
    expect(reasons(e).weaknesses).toEqual(['OFFSIDE']);
  });
  it('スルーパスは、味方が相手より先に着ける前のスペースを評価する', () => {
    const s = scene([
      player('a', 'HOME', 20, 25),
      player('b', 'HOME', 35, 15),
      player('d1', 'AWAY', 45, 40),
      player('d2', 'AWAY', 60, 25),
    ]);
    const e = evaluatePass(s, 'a', { x: 44, y: 15 }, giveWeights)!;
    expect(e.through).toBe(true);
    expect(e.receiverId).toBe('b');
    const feet = evaluatePass(s, 'a', { x: 35, y: 15 }, giveWeights)!;
    expect(e.progress).toBeGreaterThan(feet.progress);
  });
  it('点数は いちばん良い選択肢を100として ◎○△ に分ける', () => {
    const base = {
      to: { x: 0, y: 0 },
      receiverId: 'b',
      through: false,
      safety: 1,
      progress: 1,
      room: 1,
      offside: false,
    };
    expect(grade({ ...base, score: 0.9 }, 1).rating).toBe('GREAT');
    expect(grade({ ...base, score: 0.7 }, 1).rating).toBe('GOOD');
    expect(grade({ ...base, score: 0.5 }, 1).rating).toBe('TRY');
    expect(grade({ ...base, score: 0.5 }, 1).points).toBe(50);
  });
  it('ほかの こたえは、性格のちがう場所を重ならないように選ぶ', () => {
    const s = scene([
      player('a', 'HOME', 20, 25),
      player('b', 'HOME', 15, 10),
      player('c', 'HOME', 40, 30),
      player('e', 'HOME', 30, 42),
      player('d1', 'AWAY', 33, 27),
      player('d2', 'AWAY', 55, 25),
    ]);
    const alts = alternatives(giveCandidates(s, 'a'));
    expect(alts.length).toBeGreaterThanOrEqual(2);
    expect(new Set(alts.map((a) => a.kind)).size).toBe(alts.length);
    for (const a of alts)
      for (const b of alts)
        if (a !== b)
          expect(
            Math.hypot(a.to.x - b.to.x, a.to.y - b.to.y),
          ).toBeGreaterThanOrEqual(6);
    expect(alts.some((a) => a.rating === 'GREAT')).toBe(true);
  });
  it('うける位置は、受ける選手を動かして評価する', () => {
    const s = scene([
      player('a', 'HOME', 20, 25),
      player('b', 'HOME', 30, 25),
      player('d', 'AWAY', 25, 25),
    ]);
    const behind = evaluateReceive(s, 'a', 'b', { x: 30, y: 25 })!;
    const open = evaluateReceive(s, 'a', 'b', { x: 30, y: 15 })!;
    expect(open.safety).toBeGreaterThan(behind.safety);
    expect(open.score).toBeGreaterThan(behind.score);
  });
});
