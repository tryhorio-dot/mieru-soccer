import type { BoardPiece, PitchFormat, Point } from '../board/model';
import { offsideLines, onPitch } from '../board/overlays';
import type { PassEval, PassPlan, Physics, Scene } from '../quiz/evaluate';
import {
  evaluatePass,
  evaluateReceive,
  giveCandidates,
  giveWeights,
  grade,
  kidPhysics,
  planDribble,
  planPass,
  reachM,
} from '../quiz/evaluate';
import { defendModel, evaluateDefend } from '../quiz/defend';
import type { Key, Motion } from '../quiz/motion';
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

export type Status = 'PLAY' | 'CLEAR' | 'CUT' | 'OFFSIDE' | 'LIMIT' | 'STOLEN';

export interface Turn {
  from: Point;
  to: Point;
  loft: boolean;
  receiverId: string | null;
  dribble: boolean; // ボールを持つ選手が いちばん近い場所：自分で運んだ（パスの本数に数えない）
  eval: PassEval | null; // パスの評価（◎○△ のもと）
  rating: 'GREAT' | 'GOOD' | 'TRY' | null; // その場面の いちばん良いパスとくらべた評価
  outcome: 'PASS' | 'CUT' | 'OFFSIDE';
}

export interface Game {
  pitch: PitchFormat;
  pieces: readonly BoardPiece[]; // その手の はじめの位置
  ownerId: string;
  passes: number; // つながったパスの本数
  status: Status;
  turns: Turn[];
  // 考えているあいだに、みんなが向かう先。味方は パスを もらいやすい場所、相手は パスコースを
  // けす場所。ボールに いちばん近い相手（presserId）は、ボールを うばいに来る（worldAt）。
  targets: Record<string, Point>;
  presserId: string | null;
  level: number; // 相手の強さ（tuningOf）
}

// 味方（ボールを持たない選手）が 動く速さ（m/秒）。考えている間も、ボールが転がっている間も同じ。
export const offBallMs = 1.5;

// レベルごとの 相手の強さ（設計は docs/tikitaka-plan.md「17」）。味方と ボールは どのレベルも同じ。
// レベル5 は 2026-12-03 までの強さ（相手も 味方と同じ 1.5m/秒、8秒で うばう）。
export interface Tuning {
  level: number;
  awayMs: number; // 相手（うばいに来る1人を のぞく）が 動く速さ（m/秒）
  stealS: number; // ボールを持ったまま この秒数たつと、寄ってきた相手に うばわれる
  reactionS: number; // パスが出てから、相手が ボールへ動き出すまで（秒）
  loftReactionS: number; // 浮き玉のとき、相手が 落ちる場所へ動き出すまで（秒）
}
export const tunings: readonly Tuning[] = [
  { level: 1, awayMs: 0.6, stealS: 20, reactionS: 0.8, loftReactionS: 1.2 },
  { level: 2, awayMs: 0.8, stealS: 16, reactionS: 0.7, loftReactionS: 1.1 },
  { level: 3, awayMs: 1.0, stealS: 13, reactionS: 0.6, loftReactionS: 1.0 },
  { level: 4, awayMs: 1.15, stealS: 11, reactionS: 0.55, loftReactionS: 0.95 },
  { level: 5, awayMs: 1.5, stealS: 8, reactionS: 0.4, loftReactionS: 0.8 },
];
export const maxLevel = tunings[tunings.length - 1].level;
export function tuningOf(level: number): Tuning {
  return tunings.find((t) => t.level === level) ?? tunings[tunings.length - 1];
}
// ティキタカのボールは、もんだいより少し速い（パス回しの テンポを上げる。試して調整する値）。
export const tikitakaPhysics: Physics = {
  ...kidPhysics,
  ballMs: 11,
  loftMs: 9.5,
};
// そのレベルの 計算の きまり（相手の 動き出しの おそさだけが かわる）。
export function physicsOf(level: number): Physics {
  const t = tuningOf(level);
  return {
    ...tikitakaPhysics,
    reactionS: t.reactionS,
    loftReactionS: t.loftReactionS,
  };
}
const speedOf = (p: BoardPiece, t: Tuning) =>
  p.teamId === 'AWAY' ? t.awayMs : offBallMs;

// 考えはじめてから elapsedS 秒たったときの、全員の位置。
// ふつうの選手は向かう先へ まっすぐ進み（味方 offBallMs・相手 awayMs）、着いたら止まる。
// うばいに来る相手は、stealS 秒で ボールを持つ選手の 足が届く所に着く。
export function worldAt(
  g: Pick<Game, 'pieces' | 'targets' | 'presserId' | 'level'>,
  elapsedS: number,
): BoardPiece[] {
  const s = Math.max(0, elapsedS);
  const t = tuningOf(g.level);
  return g.pieces.map((p) => {
    const to = g.targets[p.id];
    if (!to) return p;
    const d = dist(p, to);
    if (d < 1e-6) return p;
    const u =
      p.id === g.presserId
        ? Math.min(1, s / t.stealS)
        : Math.min(1, (s * speedOf(p, t)) / d);
    return { ...p, x: p.x + (to.x - p.x) * u, y: p.y + (to.y - p.y) * u };
  });
}

// 待ちすぎて、ボールを うばわれた（stealS 秒の位置で止め、ボールは うばった相手の足もとへ）。
export function steal(g: Game): Game {
  const presser = g.presserId;
  if (!presser || g.status !== 'PLAY') return g;
  const pieces = worldAt(g, tuningOf(g.level).stealS);
  const by = pieces.find((p) => p.id === presser)!;
  return {
    ...g,
    pieces: withBall(pieces, by, g.pitch),
    status: 'STOLEN',
    targets: {},
  };
}

// これより近い場所のタップは、ドリブルにしない（ボールを持つ選手を さわっただけ）。
export const minDribbleM = 1.5;
// 1回のプレーの、いちばん多いパスの数（いつまでも終わらないことがないように）。
export const maxPasses = 10;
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

// 新しいプレー：自分の陣地の うしろの方の味方がボールを持つ。seed が同じなら同じ場面。
// level：相手の強さ（tuningOf）。
export function newGame(
  setup: QuizSetup,
  seed: number,
  level = maxLevel,
): Game | null {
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
      level,
      ...plansFor(pieces, owner.id, setup.pitch, level),
    };
  }
  return null;
}

// パスを出す。pieces は タップした瞬間の位置（みんな動いている）。結果と、見せる動きを返す。
export function pass(
  g: Game,
  pieces: readonly BoardPiece[],
  target: Point,
  loft: boolean,
): { turn: Turn; motion: Motion | null; next: Game } {
  const now = { ...g, pieces };
  const scene = sceneOf(now);
  const ph = physicsOf(g.level);
  // タップした場所に、チームの中で ボールを持つ選手が いちばん近いときは、自分で運ぶ（ドリブル）。
  const ownerNow = pieces.find((p) => p.id === g.ownerId)!;
  const mateD = Math.min(
    Infinity,
    ...pieces
      .filter(
        (p) => p.kind === 'PLAYER' && p.teamId === 'HOME' && p.id !== g.ownerId,
      )
      .map((p) => dist(p, target)),
  );
  const dribble = dist(ownerNow, target) < mateD;
  const plan = dribble
    ? dist(ownerNow, target) >= minDribbleM
      ? planDribble(scene, g.ownerId, target, ph)
      : null
    : planPass(scene, g.ownerId, target, ph, undefined, loft);
  const e = dribble
    ? null
    : evaluatePass(scene, g.ownerId, target, giveWeights, ph, loft);
  // ◎○△：この場面で出せる いちばん良いパスとくらべる（パスを だす と同じ）。
  const best = Math.max(
    0,
    ...giveCandidates(scene, g.ownerId, ph, true)
      .filter((c) => !c.offside)
      .map((c) => c.score),
  );
  const rating = e ? grade(e, Math.max(best, e.score)).rating : null;
  if (!plan || (!dribble && !e)) {
    // 浮き玉が とどかない・すぐ足もと など：その手は やり直し（状態は変えない）。
    return {
      turn: {
        from: pieces.find((p) => p.id === g.ownerId)!,
        to: target,
        loft,
        receiverId: null,
        dribble,
        eval: null,
        rating: null,
        outcome: 'CUT',
      },
      motion: null,
      next: g,
    };
  }
  const motion = runAll(
    scene,
    passMotion(scene, plan, ph),
    plan,
    g.pitch,
    g.level,
  );
  // パスの瞬間に、受ける選手がオフサイドの位置にいたら反則。
  const offside =
    !dribble &&
    !!offsideLines(pieces, g.pitch, true, false)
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
    dribble,
    eval: e,
    rating,
    outcome,
  };
  if (outcome !== 'PASS')
    return {
      turn,
      motion,
      next: {
        ...now,
        status: outcome,
        turns: [...g.turns, turn],
        targets: {},
      },
    };
  // とおった：受けた選手がボールを持つ。みんな、パスが つながった瞬間の位置で止まる。
  let after = pieces.map((p) => {
    if (p.id === plan.receiverId) return { ...p, x: plan.to.x, y: plan.to.y };
    const track = motion.tracks.find((tr) => tr.id === p.id);
    return track ? { ...p, ...at(track.keys, motion.duration) } : p;
  });
  const receiver = after.find((p) => p.id === plan.receiverId)!;
  after = withBall(after, receiver, g.pitch);
  // ドリブルは パスの本数に数えず、チャンスの場所は パスで うけたときだけ クリア。
  const passes = dribble ? g.passes : g.passes + 1;
  return {
    turn,
    motion,
    next: {
      ...now,
      pieces: after,
      // つぎの手で、みんなが向かう先（考えはじめたら、また動きだす）。
      ...plansFor(after, receiver.id, g.pitch, g.level),
      ownerId: receiver.id,
      passes,
      status:
        !dribble && inChance(plan.to, g.pitch)
          ? 'CLEAR'
          : passes >= maxPasses
            ? 'LIMIT'
            : 'PLAY',
      turns: [...g.turns, turn],
    },
  };
}

// ふりかえり：おわった場面で「ここに だせば つながったかも」という いちばん良いパス。
// とられた・オフサイドのときだけ（クリアや 10本つないだときは 出さない）。
// 見る位置は おわった場面の位置（とられたパスなら、パスを出した瞬間の位置）。
export function review(
  g: Game,
): { from: Point; to: Point; loft: boolean } | null {
  if (g.status !== 'CUT' && g.status !== 'OFFSIDE' && g.status !== 'STOLEN')
    return null;
  const owner = g.pieces.find((p) => p.id === g.ownerId);
  if (!owner) return null;
  // うばわれたときは、うばいに来た相手を はずして考える（うばわれる前なら 出せたパス）。
  const pieces =
    g.status === 'STOLEN'
      ? g.pieces.filter((p) => p.id !== g.presserId)
      : g.pieces;
  let best: PassEval | null = null;
  for (const c of giveCandidates(
    sceneOf({ pitch: g.pitch, pieces }),
    g.ownerId,
    physicsOf(g.level),
    true,
  ))
    if (!c.offside && c.score > (best?.score ?? 0)) best = c;
  return best
    ? { from: { x: owner.x, y: owner.y }, to: best.to, loft: best.loft }
    : null;
}

// ボールが転がっている間の動き：受け手とボールを追う相手のほかも、みんな つぎの受け手を
// 中心にした 向かう先へ動く。パスが つながった（とられた）瞬間に、全員 止まる。
function runAll(
  scene: Scene,
  m: Motion,
  plan: PassPlan,
  pitch: PitchFormat,
  level: number,
): Motion {
  const ball = m.ball[m.ball.length - 1];
  const receiverTrack = m.tracks.find((tr) => tr.id === plan.receiverId);
  // つながる瞬間：ボールが着き、受け手も そこに着いたとき（とられたら、とられた瞬間）。
  const stop =
    m.outcome === 'PASS'
      ? Math.max(
          ball.t,
          receiverTrack
            ? receiverTrack.keys[receiverTrack.keys.length - 1].t
            : 0,
        )
      : ball.t;
  // 向かう先は、受け手が ボールを持ったとして決める。
  const pieces = scene.pieces.map((p) =>
    p.id === plan.receiverId ? { ...p, x: plan.to.x, y: plan.to.y } : p,
  );
  const { targets } = plansFor(pieces, plan.receiverId, pitch, level);
  const tuning = tuningOf(level);
  const tracks = [...m.tracks];
  for (const p of scene.pieces) {
    const to = targets[p.id];
    if (!to || tracks.some((tr) => tr.id === p.id)) continue;
    const d = dist(p, to);
    if (d < 1e-6) continue;
    tracks.push({
      id: p.id,
      keys: [
        { t: 0, x: p.x, y: p.y },
        { t: d / speedOf(p, tuning), x: to.x, y: to.y },
      ],
    });
  }
  const cut = (keys: readonly Key[]): Key[] => [
    ...keys.filter((k) => k.t < stop),
    { t: stop, ...at(keys, stop) },
  ];
  return {
    ...m,
    duration: stop,
    tracks: tracks.map((tr) => ({ ...tr, keys: cut(tr.keys) })),
  };
}

// 相手の強さ・味方の うまさ（試しながら調整する値）。
// 向かう先を さがす広さ（その手の はじめの位置から。考える時間に動ける ぶんくらい）。
export function searchM(pitch: PitchFormat): number {
  return reachM(pitch);
}

// その手で、みんなが向かう先を決める。
// - 相手：ボールに いちばん近い1人は、ボールを持つ選手へ うばいに行く（足が届く所まで）。
//   ほかは、ボールに近い順に「まもる」の計算で、味方が向かう先への パスコースを いちばん
//   けせる場所へ（味方の動きを 読む。だから 待つほど パスコースが へっていく）。
//   けせる場所が ないときは、近くの あおの選手と ボールの間（パスコースの上）に立つ。
// - 味方：ボールに近い順に、「パスを うける」の計算で いちばん パスを もらいやすい場所へ
//   （いまの相手の位置から見て決める。オフサイドの位置は選ばない）。
export function plansFor(
  pieces: readonly BoardPiece[],
  ownerId: string,
  pitch: PitchFormat,
  level = maxLevel,
): Pick<Game, 'targets' | 'presserId'> {
  const ph = physicsOf(level);
  const owner = pieces.find((p) => p.id === ownerId)!;
  const range = searchM(pitch);
  const gap = minGapM(pitch);
  const targets: Record<string, Point> = {};
  let out = [...pieces];
  const place = (id: string, p: Point) => {
    targets[id] = { x: p.x, y: p.y };
    out = out.map((q) => (q.id === id ? { ...q, x: p.x, y: p.y } : q));
  };
  const crowded = (id: string, p: Point, m: number) =>
    out.some((o) => o.id !== id && o.kind === 'PLAYER' && dist(o, p) < m);
  const defenders = pieces
    .filter((p) => isField(p, 'AWAY'))
    .sort((a, b) => dist(a, owner) - dist(b, owner));
  const presser = defenders[0] ?? null;
  if (presser) {
    const d = dist(presser, owner);
    const k = d > ph.reachM ? (d - ph.reachM) / d : 0;
    place(presser.id, {
      x: presser.x + (owner.x - presser.x) * k,
      y: presser.y + (owner.y - presser.y) * k,
    });
  }
  const step = Math.max(1.5, range / 5);
  const grid = (c: Point) => {
    const pts: Point[] = [];
    for (let dx = -range; dx <= range + 1e-9; dx += step)
      for (let dy = -range; dy <= range + 1e-9; dy += step) {
        if (dx * dx + dy * dy > range * range + 1e-6) continue;
        const p = { x: c.x + dx, y: c.y + dy };
        if (onPitch(p, pitch)) pts.push(p);
      }
    return pts;
  };
  // 味方：いまの相手の位置から見て、パスを もらいやすい場所へ（うばいに来る相手は 向かう先で見る）。
  const mates = pieces
    .filter((p) => isField(p, 'HOME') && p.id !== ownerId)
    .sort((a, b) => dist(a, owner) - dist(b, owner));
  for (const mate of mates) {
    const scene: Scene = { pitch, pieces: out, homeAttacksRight: true };
    let best: { p: Point; score: number } = { p: mate, score: -1 };
    for (const p of [{ x: mate.x, y: mate.y }, ...grid(mate)]) {
      if (crowded(mate.id, p, Math.max(2, gap * 0.6))) continue;
      const e = evaluateReceive(scene, ownerId, mate.id, p, ph);
      // 少しだけ、いまの場所に近い方を よしとする（同じくらいなら むだに走らない）。
      const s = (e?.score ?? 0) - 0.01 * (dist(mate, p) / range);
      if (s > best.score + 1e-9) best = { p, score: s };
    }
    if (dist(best.p, mate) > 1e-6) place(mate.id, best.p);
  }
  const taken = new Set<string>();
  for (const d of defenders.slice(1)) {
    const m = defendModel(
      { pitch, pieces: out, homeAttacksRight: true },
      ownerId,
      d.id,
      ph,
    );
    let best: { p: Point; score: number } = { p: d, score: 0 };
    if (m)
      for (const p of grid(d)) {
        if (crowded(d.id, p, 2)) continue;
        const s = evaluateDefend(m, p).score;
        if (s > best.score + 1e-9) best = { p, score: s };
      }
    if (best.score > 0.02) {
      place(d.id, best.p);
      continue;
    }
    // けせる場所が ない：まだ だれも ついていない あおの選手の、ボール側（パスコースの上）。
    const free = out
      .filter((a) => isField(a, 'HOME') && a.id !== ownerId && !taken.has(a.id))
      .sort((a, b) => dist(a, d) - dist(b, d))[0];
    if (!free) continue;
    taken.add(free.id);
    const k = Math.min(0.5, markM / Math.max(1e-6, dist(free, owner)));
    const spot = {
      x: free.x + (owner.x - free.x) * k,
      y: free.y + (owner.y - free.y) * k,
    };
    const d0 = dist(d, spot);
    const u = d0 > range ? range / d0 : 1;
    const p = { x: d.x + (spot.x - d.x) * u, y: d.y + (spot.y - d.y) * u };
    if (!crowded(d.id, p, gap * 0.4)) place(d.id, p);
  }
  return { targets, presserId: presser?.id ?? null };
}

// マークの近さ（m）：けせる場所が ないとき、あおの選手から ボール側へ はなれる距離。
export const markM = 4;
