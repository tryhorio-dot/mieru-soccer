import type { BoardPiece, PitchFormat, Point, TeamId } from '../board/model';
import { offsideLines, onPitch } from '../board/overlays';

// もんだいの採点に使う共通の計算（評価エンジン）。設計は docs/quiz-scoring-design.md。
// 時間で考える：ボールが着く時間と、相手が反応して走って着く時間をくらべる。

// 子どもの動きの目安（初期値。保護者・指導者と試して調整する）。
export interface Physics {
  runMs: number; // 走る速さ（m/s）
  reactionS: number; // 守備が動き出すまでの時間（秒）
  ballMs: number; // 地面のパスの速さ（m/s）
  reachM: number; // 足が届く距離（m）
}
export const kidPhysics: Physics = {
  runMs: 5,
  reactionS: 0.4,
  ballMs: 9,
  reachM: 1.5,
};

// 動かす選手が届く範囲（この中で答えを探し、採点する）。
export function reachM(pitch: PitchFormat): number {
  return Math.max(8, pitch.lengthM * 0.15);
}

// 3つのものさしの重み（種類ごと）。
export interface Weights {
  safety: number;
  progress: number;
  room: number;
}
// パスを だす：前に進むことを重く。
export const giveWeights: Weights = { safety: 0.35, progress: 0.45, room: 0.2 };
// パスを うける：出し手から見た安全さを重く。
export const receiveWeights: Weights = {
  safety: 0.55,
  progress: 0.25,
  room: 0.2,
};

export interface Scene {
  pitch: PitchFormat;
  pieces: readonly BoardPiece[];
  homeAttacksRight: boolean;
}

export interface PassEval {
  to: Point;
  receiverId: string | null;
  through: boolean; // 味方の前のスペースへのパス（スルーパス）
  safety: number; // とおる かくりつ（0〜1）
  progress: number; // まえへの すすみ（0〜1）
  room: number; // うけたあとの よゆう（0〜1）
  offside: boolean;
  score: number; // 3つを重みで合わせた値（0〜1）。オフサイドは 0
}

export type Rating = 'GREAT' | 'GOOD' | 'TRY';
// 点数のついた選択肢（パスでも、まもる位置でも）。
export interface Scored {
  to: Point;
  score: number;
  offside: boolean;
}
export type Graded<T extends Scored = PassEval> = T & {
  points: number; // いちばん良い選択肢を 100 とした点数（大人向けに表示）
  rating: Rating;
};

// Math.hypot より速く、ブラウザによる差も出ない（採点では何万回も呼ぶため）。
const dist = (a: Point, b: Point) => {
  const dx = a.x - b.x,
    dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};
const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const players = (scene: Scene) =>
  scene.pieces.filter(
    (p) => p.kind === 'PLAYER' && p.teamId && onPitch(p, scene.pitch),
  );

// 相手がその場所に着く時間（反応＋走る。足が届く分は走らなくてよい）。
export function defenderTime(def: Point, p: Point, ph: Physics): number {
  return ph.reactionS + Math.max(0, dist(def, p) - ph.reachM) / ph.runMs;
}

// 攻める向きでの、グラウンドの場所の価値（0〜1）。相手ゴールに近く、中央ほど高い。
export function fieldValue(
  p: Point,
  pitch: PitchFormat,
  attacksRight: boolean,
): number {
  const forward = clamp(
    (attacksRight ? p.x : pitch.lengthM - p.x) / pitch.lengthM,
  );
  const side = Math.abs(p.y - pitch.widthM / 2) / (pitch.widthM / 2);
  // ** （べき乗）はブラウザによって最後の桁が違うため、かけ算と平方根で書く。
  return clamp(
    0.03 + 0.97 * forward * forward * (1 - 0.55 * side * Math.sqrt(side)),
  );
}

const attacksRight = (team: TeamId, homeAttacksRight: boolean) =>
  (team === 'HOME') === homeAttacksRight;

// パス（またはドリブル）の通り道と時間。相手の位置に関係なく決まる部分。
// まもるの採点では、動かす守備の選手のぶんだけを何度も計算し直すために分けている。
export interface PassPlan {
  to: Point;
  receiverId: string;
  through: boolean;
  samples: { x: number; y: number; t: number }[]; // 通り道の点と、ボールが着く時間
  arrive: number; // ボールと受け手がそろう時間
  accuracy: number;
  progress: number;
  offside: boolean;
}

// 相手 d が、通り道のどこかでボールより先に着ける時間の余裕（小さいほど危ない）。
// 通り道はまっすぐで、ボールの時間は道のりに比例するため、
// 「相手が着く時間 − ボールが着く時間」は道のりについて下に凸になる。
// そのため、全部の点を見なくても二分探索で いちばん小さい所が分かる（速さのため）。
export function pathMargin(plan: PassPlan, d: Point, ph: Physics): number {
  const s = plan.samples;
  if (!s.length) return Infinity;
  const f = (i: number) => defenderTime(d, s[i], ph) - s[i].t;
  let lo = 0,
    hi = s.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (f(mid + 1) >= f(mid)) hi = mid;
    else lo = mid + 1;
  }
  return f(lo);
}
// 相手 d が、受ける場所にボールより先に着ける時間の余裕。
export function endMargin(plan: PassPlan, d: Point, ph: Physics): number {
  return defenderTime(d, plan.to, ph) - plan.arrive;
}
// 余裕から、とおる かくりつ と うけたあとの よゆう を出す。
export function safetyOf(plan: PassPlan, path: number, end: number) {
  const margin = Math.min(path, end);
  return {
    safety: (1 / (1 + Math.exp(-margin / 0.2))) * plan.accuracy,
    room: clamp(end / 1.5),
  };
}

function samplesOf(from: Point, to: Point, speed: number) {
  const length = dist(from, to);
  const out: PassPlan['samples'] = [];
  // 1m ごとに見る（足が届く 1.5m より細かく）。
  const steps = Math.max(1, Math.ceil(length));
  for (let i = 1; i < steps; i++) {
    const s = (i / steps) * length;
    out.push({
      x: from.x + ((to.x - from.x) * s) / length,
      y: from.y + ((to.y - from.y) * s) / length,
      t: s / speed,
    });
  }
  return out;
}

const progressOf = (scene: Scene, team: TeamId, from: Point, to: Point) => {
  const right = attacksRight(team, scene.homeAttacksRight);
  const gain =
    fieldValue(to, scene.pitch, right) - fieldValue(from, scene.pitch, right);
  return clamp((gain + 0.15) / 0.5);
};

// パスを出す瞬間に、オフサイドの位置にいる味方。
export function offsideIdsOf(scene: Scene, team: TeamId): readonly string[] {
  return (
    offsideLines(scene.pieces, scene.pitch, scene.homeAttacksRight, false).find(
      (l) => l.attackingTeam === team,
    )?.offsideIds ?? []
  );
}

// 持ち主から target へのパスの計画。受け手は、いちばん早く着ける味方。
// 味方の足もと（2.5m 以内）を選んだときは、その味方の位置へのパスにする。
export function planPass(
  scene: Scene,
  ownerId: string,
  target: Point,
  ph: Physics = kidPhysics,
  offsideIds?: readonly string[],
): PassPlan | null {
  const all = players(scene);
  const owner = all.find((p) => p.id === ownerId);
  if (!owner?.teamId) return null;
  const team = owner.teamId;
  const mates = all.filter((p) => p.teamId === team && p.id !== owner.id);
  if (!mates.length) return null;
  const nearMate = mates
    .map((m) => ({ m, d: dist(m, target) }))
    .sort((a, b) => a.d - b.d)[0];
  const feet = nearMate.d <= 2.5;
  const to = feet ? { x: nearMate.m.x, y: nearMate.m.y } : target;
  const receiver = feet
    ? nearMate.m
    : mates
        .map((m) => ({ m, t: dist(m, to) / ph.runMs }))
        .sort((a, b) => a.t - b.t)[0].m;
  const recvTime = feet ? 0 : dist(receiver, to) / ph.runMs;
  const length = dist(owner, to);
  return {
    to,
    receiverId: receiver.id,
    through: !feet,
    samples: samplesOf(owner, to, ph.ballMs),
    arrive: Math.max(length / ph.ballMs, recvTime),
    // 長いパスはずれやすい（15m までは正確、そこから下がる）。
    accuracy: clamp(1 - Math.max(0, length - 15) / 30, 0.3, 1),
    progress: progressOf(scene, team, owner, to),
    // オフサイド：パスの瞬間に、受け手がオフサイドの位置にいる。
    offside: (offsideIds ?? offsideIdsOf(scene, team)).includes(receiver.id),
  };
}

// 持ち主が、ボールを持って to まで運ぶ（ドリブル）計画。まもるの採点で、相手の攻めの1つとして使う。
export function planDribble(
  scene: Scene,
  ownerId: string,
  to: Point,
  ph: Physics = kidPhysics,
): PassPlan | null {
  const owner = players(scene).find((p) => p.id === ownerId);
  if (!owner?.teamId) return null;
  // ボールを運ぶときは、走るより遅い（走る速さの 7割）。
  const speed = ph.runMs * 0.7;
  return {
    to,
    receiverId: owner.id,
    through: true,
    samples: samplesOf(owner, to, speed),
    arrive: dist(owner, to) / speed,
    accuracy: 1,
    progress: progressOf(scene, owner.teamId, owner, to),
    offside: false,
  };
}

// 持ち主から to へのパスを評価する。
export function evaluatePass(
  scene: Scene,
  ownerId: string,
  target: Point,
  weights: Weights,
  ph: Physics = kidPhysics,
): PassEval | null {
  const plan = planPass(scene, ownerId, target, ph);
  if (!plan) return null;
  const team = players(scene).find((p) => p.id === ownerId)?.teamId;
  const opponents = players(scene).filter((p) => p.teamId !== team);
  const path = Math.min(
    Infinity,
    ...opponents.map((d) => pathMargin(plan, d, ph)),
  );
  // 受ける場所：ボールと受け手がそろう時間に、相手が先に着けるか。
  const end = Math.min(
    Infinity,
    ...opponents.map((d) => endMargin(plan, d, ph)),
  );
  const { safety, room } = safetyOf(plan, path, end);
  const { progress, offside } = plan;
  const score = offside
    ? 0
    : weights.safety * safety +
      weights.progress * progress +
      weights.room * room;
  return {
    to: plan.to,
    receiverId: plan.receiverId,
    through: plan.through,
    safety,
    progress,
    room,
    offside,
    score,
  };
}

// いちばん良い選択肢を 100 として、◎（85以上）○（60以上）△ に分ける。
export function grade<T extends Scored>(item: T, best: number): Graded<T> {
  const points = best > 0 ? Math.round((item.score / best) * 100) : 0;
  return {
    ...item,
    points,
    rating: points >= 85 ? 'GREAT' : points >= 60 ? 'GOOD' : 'TRY',
  };
}

// パスの先の候補：味方の足もとと、味方の前のスペース（スルーパス）。
export function giveTargets(scene: Scene, ownerId: string): Point[] {
  const all = players(scene);
  const owner = all.find((p) => p.id === ownerId);
  if (!owner?.teamId) return [];
  const sign = attacksRight(owner.teamId, scene.homeAttacksRight) ? 1 : -1;
  const mates = all.filter(
    (p) => p.teamId === owner.teamId && p.id !== owner.id && p.role !== 'GK',
  );
  const targets: Point[] = [];
  for (const m of mates) {
    targets.push({ x: m.x, y: m.y });
    for (const ahead of [5, 9, 13])
      for (const side of [-4, 0, 4])
        targets.push({ x: m.x + sign * ahead, y: m.y + side });
  }
  return targets.filter((t) => onPitch(t, scene.pitch));
}

// パスを だす：味方の足もとと、味方の前のスペース（スルーパス）の候補。
export function giveCandidates(
  scene: Scene,
  ownerId: string,
  ph: Physics = kidPhysics,
): PassEval[] {
  const seen: PassEval[] = [];
  for (const t of giveTargets(scene, ownerId)) {
    const e = evaluatePass(scene, ownerId, t, giveWeights, ph);
    if (e) seen.push(e);
  }
  return seen;
}

// パスを うける の場所の間隔：届く範囲を半径10マスほどに分ける（8人制 1m・11人制 約1.6m）。
export function gridStepM(reach: number): number {
  return Math.max(1, reach / 10);
}

// パスを うける：受ける選手が動ける範囲の、格子状の場所。
export function receiveCandidates(
  scene: Scene,
  ownerId: string,
  receiverId: string,
  reachM: number,
  ph: Physics = kidPhysics,
): PassEval[] {
  const start = scene.pieces.find((p) => p.id === receiverId);
  if (!start) return [];
  const others = scene.pieces.filter(
    (p) => p.kind === 'PLAYER' && p.id !== receiverId,
  );
  const out: PassEval[] = [];
  const step = gridStepM(reachM);
  for (let dx = -reachM; dx <= reachM + 1e-9; dx += step)
    for (let dy = -reachM; dy <= reachM + 1e-9; dy += step) {
      // Math.hypot はブラウザ（エンジン）ごとに最後の桁が違い、ふちの点が入ったり入らなかったりする。
      // 同じ seed から必ず同じ問題を作るため、四則演算だけで判定する。
      if (dx * dx + dy * dy > reachM * reachM + 1e-6) continue;
      const p = { x: start.x + dx, y: start.y + dy };
      if (!onPitch(p, scene.pitch) || others.some((o) => dist(o, p) < 2))
        continue;
      const e = evaluateReceive(scene, ownerId, receiverId, p, ph);
      if (e) out.push(e);
    }
  return out;
}

// 受ける選手を p に動かしたときの評価（出し手から見た安全さを重く）。
export function evaluateReceive(
  scene: Scene,
  ownerId: string,
  receiverId: string,
  p: Point,
  ph: Physics = kidPhysics,
): PassEval | null {
  const pieces = scene.pieces.map((q) =>
    q.id === receiverId ? { ...q, x: p.x, y: p.y } : q,
  );
  const e = evaluatePass({ ...scene, pieces }, ownerId, p, receiveWeights, ph);
  // 別の味方の足もとになってしまう場所は、その選手が受ける位置として数えない。
  return e && e.receiverId === receiverId ? e : null;
}

// 「ほかの こたえ」：性格のちがう選択肢を最大3つ選ぶ。
// A いちばん あんぜん／B いちばん まえへ／C バランス（いちばん点が高い）。
// まもる では PRESS（ボールに よせる）・CUT（だいじな パスを けす）も使う。
export type AltKind = 'SAFE' | 'FORWARD' | 'BALANCE' | 'PRESS' | 'CUT';
export type Alternative<T extends Scored = PassEval> = Graded<T> & {
  kind: AltKind;
};
export function alternatives(items: readonly PassEval[]): Alternative[] {
  const valid = items.filter((e) => !e.offside);
  if (!valid.length) return [];
  const best = Math.max(...valid.map((e) => e.score));
  const pickBy = (pool: readonly PassEval[], key: (e: PassEval) => number) =>
    pool.reduce<PassEval | null>(
      (a, b) => (!a || key(b) > key(a) + 1e-9 ? b : a),
      null,
    );
  const balance = pickBy(valid, (e) => e.score);
  const safe = pickBy(
    valid.filter((e) => e.score >= best * 0.5),
    (e) => e.safety + e.score * 0.01,
  );
  const forward = pickBy(
    valid.filter((e) => e.safety >= 0.5),
    (e) => e.progress + e.score * 0.01,
  );
  const out: Alternative[] = [];
  for (const [kind, e] of [
    ['SAFE', safe],
    ['FORWARD', forward],
    ['BALANCE', balance],
  ] as const) {
    // 矢印と目印が重ならないよう、ほかの選択肢から 6m 以上はなれたものだけ。
    if (!e || out.some((o) => dist(o.to, e.to) < 6)) continue;
    out.push({ ...grade(e, best), kind });
  }
  return out;
}

// 解説の言葉に使う、よいところ・気をつけるところ。
export type Strength = 'SAFE' | 'FORWARD' | 'ROOM';
export type Weakness = 'RISKY' | 'BACKWARD' | 'PRESSED' | 'OFFSIDE';
export function reasons(e: PassEval): {
  strengths: Strength[];
  weaknesses: Weakness[];
} {
  if (e.offside) return { strengths: [], weaknesses: ['OFFSIDE'] };
  const strengths: Strength[] = [];
  const weaknesses: Weakness[] = [];
  if (e.safety >= 0.75) strengths.push('SAFE');
  if (e.progress >= 0.6) strengths.push('FORWARD');
  if (e.room >= 0.6) strengths.push('ROOM');
  if (e.safety < 0.5) weaknesses.push('RISKY');
  if (e.progress < 0.3) weaknesses.push('BACKWARD');
  if (e.room < 0.3) weaknesses.push('PRESSED');
  return { strengths, weaknesses };
}
