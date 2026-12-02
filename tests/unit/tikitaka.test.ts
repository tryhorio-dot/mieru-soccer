import { describe, expect, it } from 'vitest';
import type { BoardPiece } from '../../src/domain/board/model';
import { onPitch } from '../../src/domain/board/overlays';
import { quizSetup } from '../../src/data/quiz-setup';
import {
  inChance,
  maxPasses,
  movableIds,
  newGame,
  pass,
} from '../../src/domain/tikitaka/game';
import type { Game } from '../../src/domain/tikitaka/game';

const pitch = quizSetup('F8').pitch; // 68 × 50
const player = (
  id: string,
  teamId: 'HOME' | 'AWAY',
  x: number,
  y: number,
  role?: 'GK',
): BoardPiece => ({ id, kind: 'PLAYER', teamId, label: id, x, y, role });
const game = (pieces: BoardPiece[], ownerId: string): Game => ({
  pitch,
  pieces: [
    player('hgk', 'HOME', 2, 25, 'GK'),
    player('agk', 'AWAY', 66, 25, 'GK'),
    ...pieces,
    { id: 'ball', kind: 'BALL', label: '', x: 21, y: 26 },
  ],
  ownerId,
  passes: 0,
  status: 'PLAY',
  turns: [],
});

describe('ティキタカ・モード', () => {
  it('同じ seed からは同じ場面。ボールを持つのは自分の陣地の うしろの方の味方', () => {
    const a = newGame(quizSetup('F8'), 7)!;
    expect(newGame(quizSetup('F8'), 7)).toEqual(a);
    const owner = a.pieces.find((p) => p.id === a.ownerId)!;
    expect(owner.teamId).toBe('HOME');
    expect(owner.x).toBeLessThan(pitch.lengthM * 0.45);
    // 動かせるのは、ボールを持つ選手と GK 以外の味方
    const ids = movableIds(a);
    expect(ids).not.toContain(a.ownerId);
    expect(
      ids.every((id) => a.pieces.find((p) => p.id === id)!.role !== 'GK'),
    ).toBe(true);
  });
  it('とおる パスは、受けた選手がボールを持ち、相手が動く', () => {
    const g = game(
      [
        player('a', 'HOME', 20, 25),
        player('b', 'HOME', 30, 25),
        player('d', 'AWAY', 30, 45),
        player('e', 'AWAY', 50, 10),
      ],
      'a',
    );
    const r = pass(g, g.pieces, { x: 30, y: 25 }, false);
    expect(r.turn.outcome).toBe('PASS');
    expect(r.next.ownerId).toBe('b');
    expect(r.next.passes).toBe(1);
    expect(r.next.status).toBe('PLAY');
    expect(r.motion?.outcome).toBe('PASS');
    // 相手は動く（グラウンドの中）
    const moved = r.next.pieces.filter(
      (p) =>
        p.teamId === 'AWAY' &&
        p.role !== 'GK' &&
        g.pieces.find((q) => q.id === p.id)!.x !== p.x,
    );
    expect(moved.length).toBeGreaterThan(0);
    expect(r.next.pieces.every((p) => onPitch(p, pitch))).toBe(true);
  });
  it('通り道に相手がいる コロコロ は とられて終わり', () => {
    const g = game(
      [
        player('a', 'HOME', 20, 25),
        player('b', 'HOME', 34, 25),
        player('d', 'AWAY', 26, 25),
      ],
      'a',
    );
    const r = pass(g, g.pieces, { x: 34, y: 25 }, false);
    expect(r.turn.outcome).toBe('CUT');
    expect(r.next.status).toBe('CUT');
  });
  it('パスの瞬間にオフサイドの位置の味方へのパスは反則', () => {
    const g = game(
      [
        player('a', 'HOME', 30, 25),
        player('b', 'HOME', 55, 25),
        player('d', 'AWAY', 45, 10),
      ],
      'a',
    );
    const r = pass(g, g.pieces, { x: 55, y: 25 }, false);
    expect(r.turn.outcome).toBe('OFFSIDE');
    expect(r.next.status).toBe('OFFSIDE');
  });
  it('チャンスの場所（最後の3分の1の真ん中寄り）で受けたらクリア', () => {
    expect(inChance({ x: 50, y: 25 }, pitch)).toBe(true);
    expect(inChance({ x: 40, y: 25 }, pitch)).toBe(false);
    expect(inChance({ x: 50, y: 3 }, pitch)).toBe(false);
    const g = game(
      [
        player('a', 'HOME', 38, 25),
        player('b', 'HOME', 48, 25),
        player('d', 'AWAY', 60, 15),
        player('e', 'AWAY', 60, 35),
      ],
      'a',
    );
    const r = pass(g, g.pieces, { x: 48, y: 25 }, false);
    expect(r.next.status).toBe('CLEAR');
    expect(maxPasses).toBe(10);
  });
  it('とどかない浮き玉は、その手を やり直し（状態は変えない）', () => {
    const g = game(
      [player('a', 'HOME', 10, 25), player('b', 'HOME', 45, 25)],
      'a',
    );
    const r = pass(g, g.pieces, { x: 45, y: 25 }, true);
    expect(r.motion).toBeNull();
    expect(r.next).toBe(g);
  });
});
