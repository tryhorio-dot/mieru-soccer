import { describe, expect, it } from 'vitest';
import type { BoardPiece } from '../../src/domain/board/model';
import { onPitch } from '../../src/domain/board/overlays';
import { quizSetup } from '../../src/data/quiz-setup';
import {
  approachAt,
  approachMs,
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
  approach: {},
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
  it('とおる パスは、受けた選手がボールを持つ。相手は いったん止まり、考えている間に だんだん迫る', () => {
    const g = game(
      [
        player('a', 'HOME', 20, 25),
        player('b', 'HOME', 30, 25),
        player('d', 'AWAY', 30, 45),
        player('e', 'AWAY', 50, 10),
        // ボールを追った相手は もう守る位置の近くにいるので、迫る人がいるよう 遠い相手も置く。
        player('f', 'AWAY', 55, 40),
      ],
      'a',
    );
    const r = pass(g, g.pieces, { x: 30, y: 25 }, false);
    expect(r.turn.outcome).toBe('PASS');
    expect(r.next.ownerId).toBe('b');
    expect(r.next.passes).toBe(1);
    expect(r.next.status).toBe('PLAY');
    expect(r.motion?.outcome).toBe('PASS');
    // パスが止まった直後の相手は、動きの最後の位置に いる（ボールを追った人は そこで止まり、
    // ほかの人は 動いていない）。画面が もとの位置に もどって見えないように。
    const away = (ps: readonly BoardPiece[]) =>
      ps.filter((p) => p.teamId === 'AWAY' && p.role !== 'GK');
    for (const p of away(r.next.pieces)) {
      const track = r.motion!.tracks.find((tr) => tr.id === p.id);
      const before = g.pieces.find((q) => q.id === p.id)!;
      const end = track ? track.keys[track.keys.length - 1] : before;
      expect(p.x).toBeCloseTo(end.x);
      expect(p.y).toBeCloseTo(end.y);
    }
    // 迫る先がある。1秒で 1.5m ずつ近づき、いつかは着く（グラウンドの中）。
    const ids = Object.keys(r.next.approach);
    expect(ids.length).toBeGreaterThan(0);
    const id = ids[0];
    const start = r.next.pieces.find((p) => p.id === id)!;
    const to = r.next.approach[id];
    const at1 = approachAt(r.next, 1).find((p) => p.id === id)!;
    expect(Math.hypot(at1.x - start.x, at1.y - start.y)).toBeCloseTo(
      Math.min(approachMs, Math.hypot(to.x - start.x, to.y - start.y)),
    );
    const late = approachAt(r.next, 60);
    expect(late.find((p) => p.id === id)).toMatchObject(to);
    expect(late.every((p) => onPitch(p, pitch))).toBe(true);
    // あおの選手は迫ってこない。
    expect(late.filter((p) => p.teamId === 'HOME')).toEqual(
      r.next.pieces.filter((p) => p.teamId === 'HOME'),
    );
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
