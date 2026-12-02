import type { BoardPiece, PitchFormat, Point } from '../board/model';
import { offsideLines, onPitch } from '../board/overlays';
import type { PassEval, Scene } from '../quiz/evaluate';
import {
  evaluatePass,
  giveCandidates,
  giveWeights,
  grade,
  kidPhysics,
  planPass,
  reachM,
} from '../quiz/evaluate';
import { defendModel, evaluateDefend } from '../quiz/defend';
import type { Motion } from '../quiz/motion';
import { at, passMotion } from '../quiz/motion';
import type { QuizSetup, Rng } from '../quiz/generate';
import {
  minGapM,
  randomScene,
  seededRng,
  spaced,
  withBall,
} from '../quiz/generate';

// ティキタカ・モードの進め方（画面に依存しない）。設計は docs/tikitaka-plan.md「3」。
// あお（HOME・右へ攻める）がボールを持ち、1手ずつ パスをつないで、相手ゴール前の
// 「チャンスの場所」で受けたらクリア。結果は採点と同じ時間の計算で決める（乱数は使わない）。

export type Status = 'PLAY' | 'CLEAR' | 'CUT' | 'OFFSIDE' | 'LIMIT';

export interface Turn {
  from: Point;
  to: Point;
  loft: boolean;
  receiverId: string | null;
  movedId: string | null; // この手で動かした味方
  eval: PassEval | null; // パスの評価（◎○△ のもと）
  rating: 'GREAT' | 'GOOD' | 'TRY' | null; // その場面の いちばん良いパスとくらべた評価
  outcome: 'PASS' | 'CUT' | 'OFFSIDE';
}

export interface Game {
  pitch: PitchFormat;
  pieces: readonly BoardPiece[];
  ownerId: string;
  passes: number; // つながったパスの本数
  status: Status;
  turns: Turn[];
  // 相手が この手のあいだに 迫っていく先（守る位置）。パスが止まったら相手もいったん止まり、
  // つぎのパスを考えているあいだに、ここへ だんだん近づく（approachAt）。
  approach: Record<string, Point>;
}

// 相手が迫る速さ（m/秒。考えている時間に対して）。試しながら調整する値。
export const approachMs = 1.5;

// 考えはじめてから elapsedS 秒たったときの、全員の位置（相手だけが迫ってくる）。
export function approachAt(
  g: Pick<Game, 'pieces' | 'approach'>,
  elapsedS: number,
): BoardPiece[] {
  const step = Math.max(0, elapsedS) * approachMs;
  return g.pieces.map((p) => {
    const to = g.approach[p.id];
    if (!to) return p;
    const d = dist(p, to);
    if (d < 1e-6) return p;
    const u = Math.min(1, step / d);
    return { ...p, x: p.x + (to.x - p.x) * u, y: p.y + (to.y - p.y) * u };
  });
}
// 相手の迫る先を決める（守る位置。動ける距離は respond と同じ）。
function approachOf(
  pieces: readonly BoardPiece[],
  ownerId: string,
  pitch: PitchFormat,
): Record<string, Point> {
  const target = respond(pieces, ownerId, pitch);
  const out: Record<string, Point> = {};
  for (const p of target) {
    const before = pieces.find((q) => q.id === p.id);
    if (before && p.teamId === 'AWAY' && dist(before, p) > 1e-6)
      out[p.id] = { x: p.x, y: p.y };
  }
  return out;
}

// 1回のプレーの、いちばん多いパスの数（いつまでも終わらないことがないように）。
export const maxPasses = 10;
const ph = kidPhysics;
const dist = (a: Point, b: Point) => {
  const dx = a.x - b.x,
    dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};
const isField = (p: BoardPiece, team: 'HOME' | 'AWAY') =>
  p.kind === 'PLAYER' && p.teamId === team && p.role !== 'GK';
const sceneOf = (g: Pick<Game, 'pitch' | 'pieces'>): Scene => ({
  pitch: g.pitch,
  pieces: g.pieces,
  homeAttacksRight: true,
});

// 相手ゴール前の「チャンスの場所」：最後の3分の1で、ゴールの正面寄り。
export function inChance(p: Point, pitch: PitchFormat): boolean {
  return (
    p.x >= (pitch.lengthM * 2) / 3 &&
    Math.abs(p.y - pitch.widthM / 2) <= pitch.widthM * 0.3
  );
}

// 1手で、味方が動ける距離（その手の はじめの位置から）。
export function moveRangeM(pitch: PitchFormat): number {
  return reachM(pitch);
}

// 新しいプレー：自分の陣地の うしろの方の味方がボールを持つ。seed が同じなら同じ場面。
export function newGame(setup: QuizSetup, seed: number): Game | null {
  const rng: Rng = seededRng(seed);
  for (let attempt = 0; attempt < 60; attempt++) {
    const base = randomScene(setup, rng);
    if (!spaced(base, setup.pitch)) continue;
    const owners = base.filter(
      (p) => isField(p, 'HOME') && p.x < setup.pitch.lengthM * 0.45,
    );
    if (!owners.length) continue;
    const owner = owners[Math.floor(rng() * owners.length)];
    const pieces = withBall(base, owner, setup.pitch);
    return {
      pitch: setup.pitch,
      pieces,
      ownerId: owner.id,
      passes: 0,
      status: 'PLAY',
      turns: [],
      approach: approachOf(pieces, owner.id, setup.pitch),
    };
  }
  return null;
}

// その手で動かせる味方：ボールを持つ選手と GK 以外。
export function movableIds(g: Game): string[] {
  return g.pieces
    .filter((p) => isField(p, 'HOME') && p.id !== g.ownerId)
    .map((p) => p.id);
}

// パスを出す。pieces は子どもが味方を動かしたあとの位置。結果と、見せる動きを返す。
export function pass(
  g: Game,
  pieces: readonly BoardPiece[],
  target: Point,
  loft: boolean,
): { turn: Turn; motion: Motion | null; next: Game } {
  const now = { ...g, pieces };
  const scene = sceneOf(now);
  // 子どもが動かした味方（相手は迫ってきて動いているので数えない）。
  const movedId =
    pieces.find((p) => {
      const before = g.pieces.find((q) => q.id === p.id);
      return (
        before &&
        p.kind === 'PLAYER' &&
        p.teamId === 'HOME' &&
        dist(before, p) > 1e-6
      );
    })?.id ?? null;
  const plan = planPass(scene, g.ownerId, target, ph, undefined, loft);
  const e = evaluatePass(scene, g.ownerId, target, giveWeights, ph, loft);
  // ◎○△：この場面で出せる いちばん良いパスとくらべる（パスを だす と同じ）。
  const best = Math.max(
    0,
    ...giveCandidates(scene, g.ownerId, ph, true)
      .filter((c) => !c.offside)
      .map((c) => c.score),
  );
  const rating = e ? grade(e, Math.max(best, e.score)).rating : null;
  if (!plan || !e) {
    // 浮き玉が とどかない など：その手は やり直し（状態は変えない）。
    return {
      turn: {
        from: pieces.find((p) => p.id === g.ownerId)!,
        to: target,
        loft,
        receiverId: null,
        movedId,
        eval: null,
        rating: null,
        outcome: 'CUT',
      },
      motion: null,
      next: g,
    };
  }
  const motion = passMotion(scene, plan, ph);
  // パスの瞬間に、受ける選手がオフサイドの位置にいたら反則。
  const offside = !!offsideLines(pieces, g.pitch, true, false)
    .find((l) => l.attackingTeam === 'HOME')
    ?.offsideIds.includes(plan.receiverId);
  const outcome: Turn['outcome'] = offside
    ? 'OFFSIDE'
    : motion.outcome === 'CUT'
      ? 'CUT'
      : 'PASS';
  const turn: Turn = {
    from: plan.from,
    to: plan.to,
    loft,
    receiverId: plan.receiverId,
    movedId,
    eval: e,
    rating,
    outcome,
  };
  if (outcome !== 'PASS')
    return {
      turn,
      motion,
      next: { ...now, status: outcome, turns: [...g.turns, turn] },
    };
  // とおった：受けた選手がボールを持つ。動きの中で走った選手（ボールを追った相手など）は、
  // 動きが終わった位置に そのまま いる（画面が もとの位置に もどって見えないように）。
  let after = pieces.map((p) => {
    if (p.id === plan.receiverId) return { ...p, x: plan.to.x, y: plan.to.y };
    const track = motion.tracks.find((tr) => tr.id === p.id);
    return track ? { ...p, ...at(track.keys, motion.duration) } : p;
  });
  const receiver = after.find((p) => p.id === plan.receiverId)!;
  after = withBall(after, receiver, g.pitch);
  // 相手は、パスが止まったところで いったん止まる（つぎの手で だんだん迫る）。
  const passes = g.passes + 1;
  return {
    turn,
    motion,
    next: {
      ...now,
      pieces: after,
      approach: approachOf(after, receiver.id, g.pitch),
      ownerId: receiver.id,
      passes,
      status: inChance(plan.to, g.pitch)
        ? 'CLEAR'
        : passes >= maxPasses
          ? 'LIMIT'
          : 'PLAY',
      turns: [...g.turns, turn],
    },
  };
}

// 相手の強さ（試しながら調整する値）：動ける距離の割合、まもるの計算で動く人数、マークの近さ（m）。
export const defenseRange = 0.6;
export const nearDefenders = 2;
export const markM = 4;

// 相手の動き：ボールに近い2人は「まもる」の計算で いちばん良い位置へ（動ける範囲は 味方と同じ）、
// ほかの相手は、近くの あおの選手を ゴール側から マークする（少し はなれて）。
export function respond(
  pieces: readonly BoardPiece[],
  ownerId: string,
  pitch: PitchFormat,
): BoardPiece[] {
  const owner = pieces.find((p) => p.id === ownerId)!;
  // 相手が1手で動ける距離は、味方の 6割（ボールが動いている短い時間だけ動ける）。
  const range = moveRangeM(pitch) * defenseRange;
  const gap = minGapM(pitch);
  let out = [...pieces];
  const defenders = out
    .filter((p) => isField(p, 'AWAY'))
    .sort((a, b) => dist(a, owner) - dist(b, owner));
  const near = defenders.slice(0, nearDefenders);
  for (const d of near) {
    const m = defendModel(
      { pitch, pieces: out, homeAttacksRight: true },
      ownerId,
      d.id,
    );
    if (!m) continue;
    let best: { p: Point; score: number } = { p: d, score: 0 };
    const step = Math.max(1.5, range / 5);
    for (let dx = -range; dx <= range + 1e-9; dx += step)
      for (let dy = -range; dy <= range + 1e-9; dy += step) {
        if (dx * dx + dy * dy > range * range + 1e-6) continue;
        const p = { x: d.x + dx, y: d.y + dy };
        if (!onPitch(p, pitch)) continue;
        if (
          out.some(
            (o) => o.id !== d.id && o.kind === 'PLAYER' && dist(o, p) < 2,
          )
        )
          continue;
        const s = evaluateDefend(m, p).score;
        if (s > best.score + 1e-9) best = { p, score: s };
      }
    out = out.map((q) =>
      q.id === d.id ? { ...q, x: best.p.x, y: best.p.y } : q,
    );
  }
  // マーク：まだマークされていない あおの選手のうち いちばん近い選手の、ゴール側 4m。
  const goal = { x: pitch.lengthM, y: pitch.widthM / 2 };
  const taken = new Set<string>();
  const attackers = out.filter((p) => isField(p, 'HOME') && p.id !== ownerId);
  for (const d of defenders.slice(nearDefenders)) {
    const cur = out.find((q) => q.id === d.id)!;
    const free = attackers
      .filter((a) => !taken.has(a.id))
      .sort((a, b) => dist(a, cur) - dist(b, cur))[0];
    if (!free) continue;
    taken.add(free.id);
    const k = markM / Math.max(1e-6, dist(free, goal));
    const spot = {
      x: free.x + (goal.x - free.x) * k,
      y: free.y + (goal.y - free.y) * k,
    };
    const d0 = dist(cur, spot);
    const u = d0 > range ? range / d0 : 1;
    const p = {
      x: cur.x + (spot.x - cur.x) * u,
      y: cur.y + (spot.y - cur.y) * u,
    };
    if (
      out.some(
        (o) => o.id !== d.id && o.kind === 'PLAYER' && dist(o, p) < gap * 0.4,
      )
    )
      continue;
    out = out.map((q) => (q.id === d.id ? { ...q, x: p.x, y: p.y } : q));
  }
  return out;
}
