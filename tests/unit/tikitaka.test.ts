import { describe, expect, it } from 'vitest';
import type { BoardPiece } from '../../src/domain/board/model';
import { onPitch } from '../../src/domain/board/overlays';
import { quizSetup } from '../../src/data/quiz-setup';
import {
  inChance,
  maxPasses,
  newGame,
  offBallMs,
  pass,
  plansFor,
  review,
  physicsOf,
  steal,
  tikitakaPhysics,
  tunings,
  tuningOf,
  worldAt,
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
  targets: {},
  presserId: null,
  level: 5,
});

describe('ティキタカ・モード', () => {
  it('同じ seed からは同じ場面。ボールを持つのは自分の陣地の うしろの方の味方', () => {
    const a = newGame(quizSetup('F8'), 7)!;
    expect(newGame(quizSetup('F8'), 7)).toEqual(a);
    const owner = a.pieces.find((p) => p.id === a.ownerId)!;
    expect(owner.teamId).toBe('HOME');
    expect(owner.x).toBeLessThan(pitch.lengthM * 0.45);
    // 向かう先があるのは GK 以外の選手だけ。ボールを持つ選手は動かない。
    const ids = Object.keys(a.targets);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).not.toContain(a.ownerId);
    for (const id of ids) {
      const p = a.pieces.find((q) => q.id === id)!;
      expect(p.role).not.toBe('GK');
      expect(onPitch(a.targets[id], pitch)).toBe(true);
    }
  });
  it('考えている間、みんな向かう先へ動く。いちばん近い相手が うばいに来て、8秒で うばう', () => {
    const g = newGame(quizSetup('F8'), 7)!;
    const { stealS } = tuningOf(g.level);
    expect(stealS).toBe(8);
    const owner = g.pieces.find((p) => p.id === g.ownerId)!;
    const presser = g.pieces.find((p) => p.id === g.presserId)!;
    expect(presser.teamId).toBe('AWAY');
    // いちばん近い相手
    const away = g.pieces.filter((p) => p.teamId === 'AWAY' && p.role !== 'GK');
    const d = (p: { x: number; y: number }) =>
      Math.hypot(p.x - owner.x, p.y - owner.y);
    expect(d(presser)).toBeCloseTo(Math.min(...away.map(d)));
    // ふつうの選手は 1秒で offBallMs だけ進む（着いたら止まる）。
    for (const [id, to] of Object.entries(g.targets)) {
      if (id === g.presserId) continue;
      const start = g.pieces.find((p) => p.id === id)!;
      const at1 = worldAt(g, 1).find((p) => p.id === id)!;
      expect(Math.hypot(at1.x - start.x, at1.y - start.y)).toBeCloseTo(
        Math.min(offBallMs, Math.hypot(to.x - start.x, to.y - start.y)),
      );
      expect(worldAt(g, 60).find((p) => p.id === id)).toMatchObject(to);
    }
    // うばいに来る相手は、8秒で 足が届く所（1.5m）に着く。
    const late = worldAt(g, stealS).find((p) => p.id === g.presserId)!;
    expect(d(late)).toBeCloseTo(Math.min(1.5, d(presser)));
    const half = worldAt(g, stealS / 2).find((p) => p.id === g.presserId)!;
    expect(d(half)).toBeGreaterThan(d(late));
    // 8秒たつと うばわれて おわり。ボールは うばった相手の足もと。
    const s = steal(g);
    expect(s.status).toBe('STOLEN');
    const ball = s.pieces.find((p) => p.kind === 'BALL')!;
    const by = s.pieces.find((p) => p.id === g.presserId)!;
    const near = s.pieces
      .filter((p) => p.kind === 'PLAYER')
      .sort(
        (p, q) =>
          Math.hypot(p.x - ball.x, p.y - ball.y) -
          Math.hypot(q.x - ball.x, q.y - ball.y),
      )[0];
    expect(near.id).toBe(by.id);
    expect(steal(s)).toBe(s);
  });
  it('味方は パスを もらいやすい場所へ、相手は パスコースを けす場所へ向かう', () => {
    const pieces = game(
      [
        player('a', 'HOME', 20, 25),
        // b は 相手の すぐうしろ（パスが とおりにくい）
        player('b', 'HOME', 34, 25),
        player('d', 'AWAY', 27, 25),
        player('e', 'AWAY', 45, 12),
      ],
      'a',
    ).pieces;
    const { targets, presserId } = plansFor(pieces, 'a', pitch);
    expect(presserId).toBe('d');
    // b は 相手の かげから出る（ボールと b を むすぶ線から はなれる）。
    const b = targets.b;
    expect(b).toBeDefined();
    expect(Math.abs(b.y - 25)).toBeGreaterThan(1.5);
    // e は うごく（パスコースを けしに行く）。
    expect(targets.e).toBeDefined();
  });
  it('とおる パスは、受けた選手がボールを持つ。転がっている間は みんな動き、つながった瞬間に止まる', () => {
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
    // ボールが着いた瞬間（受け手も着いた瞬間）に、動きは おわる。
    const m = r.motion!;
    const ballEnd = m.ball[m.ball.length - 1].t;
    expect(m.duration).toBeCloseTo(ballEnd);
    for (const tr of m.tracks)
      expect(tr.keys[tr.keys.length - 1].t).toBeCloseTo(m.duration);
    // 受け手と ボールを持っていた選手のほかにも、動いた選手がいる（敵も味方も）。
    const moved = (team: 'HOME' | 'AWAY') =>
      m.tracks.some((tr) => {
        const p = g.pieces.find((q) => q.id === tr.id)!;
        const end = tr.keys[tr.keys.length - 1];
        return (
          p.teamId === team &&
          p.id !== 'b' &&
          Math.hypot(end.x - p.x, end.y - p.y) > 0.1
        );
      });
    expect(moved('AWAY')).toBe(true);
    expect(moved('HOME')).toBe(true);
    // つぎの手の はじめは、止まった位置（画面が もとの位置に もどって見えないように）。
    for (const p of r.next.pieces) {
      if (p.kind !== 'PLAYER' || p.id === 'b') continue;
      const track = m.tracks.find((tr) => tr.id === p.id);
      const before = g.pieces.find((q) => q.id === p.id)!;
      const end = track ? track.keys[track.keys.length - 1] : before;
      expect(p.x).toBeCloseTo(end.x);
      expect(p.y).toBeCloseTo(end.y);
    }
    // つぎの手でも、みんな向かう先がある（グラウンドの中）。
    expect(Object.keys(r.next.targets).length).toBeGreaterThan(0);
    expect(r.next.presserId).not.toBeNull();
    expect(worldAt(r.next, 60).every((p) => onPitch(p, pitch))).toBe(true);
  });
  it('ボールは もんだいより少し速い', () => {
    const g = game(
      [player('a', 'HOME', 20, 25), player('b', 'HOME', 31, 25)],
      'a',
    );
    const r = pass(g, g.pieces, { x: 31, y: 25 }, false);
    expect(tikitakaPhysics.ballMs).toBeGreaterThan(9);
    const ball = r.motion!.ball;
    expect(ball[ball.length - 1].t).toBeCloseTo(11 / tikitakaPhysics.ballMs);
  });
  it('タップした場所に ボールを持つ選手が いちばん近いときは、自分で運ぶ（ドリブル）', () => {
    const g = game(
      [
        player('a', 'HOME', 20, 25),
        player('b', 'HOME', 34, 25),
        player('d', 'AWAY', 50, 10),
      ],
      'a',
    );
    const r = pass(g, g.pieces, { x: 26, y: 25 }, false);
    expect(r.turn.dribble).toBe(true);
    expect(r.turn.outcome).toBe('PASS');
    expect(r.next.ownerId).toBe('a');
    // パスの本数には数えない。
    expect(r.next.passes).toBe(0);
    expect(r.next.status).toBe('PLAY');
    expect(r.next.pieces.find((p) => p.id === 'a')).toMatchObject({
      x: 26,
      y: 25,
    });
    // 味方のほうが近ければ パス。
    const p2 = pass(g, g.pieces, { x: 29, y: 25 }, false);
    expect(p2.turn.dribble).toBe(false);
    expect(p2.next.ownerId).toBe('b');
    // 自分の足もとを さわっただけなら、何もしない。
    const r0 = pass(g, g.pieces, { x: 20.5, y: 25 }, false);
    expect(r0.motion).toBeNull();
    expect(r0.next).toBe(g);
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
  it('ふりかえり：とられたら、その場面で いちばん良いパス（とおる パス）を しめす', () => {
    const g = game(
      [
        player('a', 'HOME', 20, 25),
        player('b', 'HOME', 34, 25),
        player('c', 'HOME', 28, 40),
        player('d', 'AWAY', 26, 25),
      ],
      'a',
    );
    expect(review(g)).toBeNull(); // まだ プレー中
    const r = pass(g, g.pieces, { x: 34, y: 25 }, false);
    expect(r.next.status).toBe('CUT');
    const h = review(r.next)!;
    expect(h).not.toBeNull();
    expect(h.from).toMatchObject({ x: 20, y: 25 });
    // しめした パスは、出すと とおる。
    const again = pass(g, g.pieces, h.to, h.loft);
    expect(again.turn.outcome).toBe('PASS');
    // うばわれたときも 出す。
    expect(review(steal(newGame(quizSetup('F8'), 7)!))).not.toBeNull();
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

describe('ティキタカのレベル', () => {
  it('レベル5 は これまでの強さ。レベルが下がるほど 相手が おそい', () => {
    expect(tuningOf(5)).toMatchObject({
      awayMs: offBallMs,
      stealS: 8,
      reactionS: tikitakaPhysics.reactionS,
      loftReactionS: tikitakaPhysics.loftReactionS,
    });
    expect(physicsOf(5)).toEqual(tikitakaPhysics);
    expect(tunings.map((t) => t.level)).toEqual([1, 2, 3, 4, 5]);
    for (let i = 1; i < tunings.length; i++) {
      const [a, b] = [tunings[i - 1], tunings[i]];
      expect(a.awayMs).toBeLessThan(b.awayMs);
      expect(a.stealS).toBeGreaterThan(b.stealS);
      expect(a.reactionS).toBeGreaterThan(b.reactionS);
      expect(a.loftReactionS).toBeGreaterThan(b.loftReactionS);
    }
    // 味方と ボールは どのレベルも同じ。
    for (const t of tunings) {
      const ph = physicsOf(t.level);
      expect(ph.runMs).toBe(tikitakaPhysics.runMs);
      expect(ph.ballMs).toBe(tikitakaPhysics.ballMs);
      expect(ph.reachM).toBe(tikitakaPhysics.reachM);
    }
  });
  it('同じ seed なら、レベルを かえても はじめの配置は同じ。相手だけ おそく動く', () => {
    const g1 = newGame(quizSetup('F8'), 7, 1)!;
    const g5 = newGame(quizSetup('F8'), 7, 5)!;
    expect(g1.level).toBe(1);
    expect(g1.pieces).toEqual(g5.pieces);
    expect(g1.ownerId).toBe(g5.ownerId);
    const t1 = tuningOf(1);
    for (const [id, to] of Object.entries(g1.targets)) {
      if (id === g1.presserId) continue;
      const start = g1.pieces.find((p) => p.id === id)!;
      const at1 = worldAt(g1, 1).find((p) => p.id === id)!;
      const speed = start.teamId === 'AWAY' ? t1.awayMs : offBallMs;
      expect(Math.hypot(at1.x - start.x, at1.y - start.y)).toBeCloseTo(
        Math.min(speed, Math.hypot(to.x - start.x, to.y - start.y)),
      );
    }
    // うばいに来るまで、レベル1は 20秒。
    const owner = g1.pieces.find((p) => p.id === g1.ownerId)!;
    const by = worldAt(g1, t1.stealS).find((p) => p.id === g1.presserId)!;
    expect(Math.hypot(by.x - owner.x, by.y - owner.y)).toBeLessThanOrEqual(
      1.5 + 1e-6,
    );
    expect(steal(g1).status).toBe('STOLEN');
  });
});
