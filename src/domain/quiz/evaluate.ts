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
  loftMs: number; // 浮き玉（フワッと）の飛ぶ速さ（m/s）
  controlS: number; // 落ちてきた浮き玉を止めるのにかかる時間（秒）
  loftGuardStartM: number; // 浮き玉を相手がさわれる、けった直後の長さ（m）
  loftGuardEndM: number; // 浮き玉を相手がさわれる、落ちる前の長さ（m）
  loftReactionS: number; // 浮き玉の落ちる場所へ、相手が動き出すまでの時間（どこに落ちるか見きわめる。秒）
}
export const kidPhysics: Physics = {
  runMs: 5,
  reactionS: 0.4,
  ballMs: 9,
  reachM: 1.5,
  loftMs: 8,
  controlS: 0.25,
  loftGuardStartM: 2,
  loftGuardEndM: 3,
  loftReactionS: 0.8,
};

// 浮き玉が とどく距離（5人制 20m・8人制 25m・11人制 30m）。これより遠い浮き玉は選べない。
export function maxLoftM(pitch: PitchFormat): number {
  return pitch.lengthM < 50 ? 20 : pitch.lengthM < 80 ? 25 : 30;
}
// 浮き玉の いちばん短い距離（近すぎる浮き玉は使わない）。
export const minLoftM = 6;

// 動かす選手が届く範囲（この中で答えを探し、採点する）。
export function reachM(pitch: PitchFormat): number {
  return Math.max(8, pitch.lengthM * 0.15);
}

// 3つのものさしの重み（種類ごと）。
export interface Weights {
  safety: number;
  progress: number;
  room: number;
  risk: number; // とられたときの きけん（点数から引く）
}
// パスを だす：前に進むことを重く。
export const giveWeights: Weights = {
  safety: 0.35,
  progress: 0.45,
  room: 0.2,
  risk: 0.3,
};
// パスを うける：出し手から見た安全さを重く。
export const receiveWeights: Weights = {
  safety: 0.55,
  progress: 0.25,
  room: 0.2,
  risk: 0.2,
};

// スペース（走りこむ）：とおる かくりつ（相手より先に着けるか）を重く、前に進む価値も見る。
export const runWeights: Weights = {
  safety: 0.45,
  progress: 0.35,
  room: 0.2,
  risk: 0.2,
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
  loft: boolean; // 浮き玉（フワッと）
  safety: number; // とおる かくりつ（0〜1）
  progress: number; // まえへの すすみ（0〜1）
  room: number; // うけたあとの よゆう（0〜1）
  risk: number; // とられたときの きけん（0〜1）：とられる見こみ × とられた場所の危なさ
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
export function defenderTime(
  def: Point,
  p: Point,
  ph: Physics,
  reaction = ph.reactionS,
): number {
  return reaction + Math.max(0, dist(def, p) - ph.reachM) / ph.runMs;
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
  from: Point;
  to: Point;
  receiverId: string;
  through: boolean;
  loft: boolean;
  ballTime: number; // ボールが to に着く（浮き玉は落ちる）時間
  samples: { x: number; y: number; t: number }[]; // 通り道の点と、ボールが着く時間
  split: number; // 浮き玉では、samples の ここから先が「落ちる前」の部分（コロコロは samples.length）
  arrive: number; // ボールと受け手がそろう時間（相手がこれより先に着くと とられる）
  settle: number; // 受けたボールを止めるまでの時間（浮き玉。うけたあとの よゆう から引く）
  accuracy: number;
  progress: number;
  offside: boolean;
}

// 相手 d が、通り道のどこかでボールより先に着ける時間の余裕（小さいほど危ない）。
// 通り道はまっすぐで、ボールの時間は道のりに比例するため、
// 「相手が着く時間 − ボールが着く時間」は道のりについて下に凸になる。
// そのため、全部の点を見なくても二分探索で いちばん小さい所が分かる（速さのため）。
// 浮き玉は、さわれる部分（けった直後・落ちる前）が2つに分かれるので、それぞれで探す。
export function pathMargin(plan: PassPlan, d: Point, ph: Physics): number {
  const s = plan.samples;
  // 浮き玉の落ちる前の部分は、見きわめる時間のぶん 相手の動き出しが遅い。
  const late = plan.loft ? ph.loftReactionS : ph.reactionS;
  const f = (i: number) =>
    defenderTime(d, s[i], ph, i >= plan.split ? late : ph.reactionS) - s[i].t;
  const least = (from: number, to: number) => {
    if (from > to) return Infinity;
    let lo = from,
      hi = to;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (f(mid + 1) >= f(mid)) hi = mid;
      else lo = mid + 1;
    }
    return f(lo);
  };
  return Math.min(least(0, plan.split - 1), least(plan.split, s.length - 1));
}
// 相手 d が、受ける場所にボールより先に着ける時間の余裕。
export function endMargin(plan: PassPlan, d: Point, ph: Physics): number {
  const reaction = plan.loft ? ph.loftReactionS : ph.reactionS;
  return defenderTime(d, plan.to, ph, reaction) - plan.arrive;
}
// 余裕から、とおる かくりつ と うけたあとの よゆう を出す。
export function safetyOf(plan: PassPlan, path: number, end: number) {
  const margin = Math.min(path, end);
  return {
    safety: (1 / (1 + Math.exp(-margin / 0.2))) * plan.accuracy,
    room: clamp((end - plan.settle) / 1.5),
  };
}

// keep：その道のり s の点を、相手と比べるか（浮き玉は頭の上を飛ぶ部分を比べない）。
function samplesOf(
  from: Point,
  to: Point,
  speed: number,
  keep: (s: number) => boolean = () => true,
) {
  const length = dist(from, to);
  const out: PassPlan['samples'] = [];
  // 1m ごとに見る（足が届く 1.5m より細かく）。
  const steps = Math.max(1, Math.ceil(length));
  for (let i = 1; i < steps; i++) {
    const s = (i / steps) * length;
    if (!keep(s)) continue;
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
  loft = false, // 浮き玉（フワッと）。とどかない・近すぎる浮き玉は null
  receiverId?: string, // 受け手を決めておく（スペース：走りこむ選手が受ける）
): PassPlan | null {
  const all = players(scene);
  const owner = all.find((p) => p.id === ownerId);
  if (!owner?.teamId) return null;
  const team = owner.teamId;
  const mates = all.filter(
    (p) =>
      p.teamId === team &&
      p.id !== owner.id &&
      (!receiverId || p.id === receiverId),
  );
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
  if (loft && (length < minLoftM || length > maxLoftM(scene.pitch)))
    return null;
  const speed = loft ? ph.loftMs : ph.ballMs;
  // 浮き玉：相手と比べるのは、けった直後と落ちる前だけ（途中は頭の上）。
  const early = (s: number) => s <= ph.loftGuardStartM + 1e-9;
  const samples = loft
    ? samplesOf(
        owner,
        to,
        speed,
        (s) => early(s) || s >= length - ph.loftGuardEndM - 1e-9,
      )
    : samplesOf(owner, to, speed);
  const split = loft
    ? samples.findIndex((p) => !early(dist(owner, p)))
    : samples.length;
  return {
    from: { x: owner.x, y: owner.y },
    to,
    receiverId: receiver.id,
    through: !feet,
    loft,
    ballTime: length / speed,
    samples,
    split: split < 0 ? samples.length : split,
    arrive: Math.max(length / speed, recvTime),
    // 浮き玉は、落ちたボールを止める時間がかかる（そのぶん、受けたあとの よゆう が減る）。
    settle: loft ? ph.controlS : 0,
    // ねらいのずれ：コロコロは 15m までは正確、そこから下がる。浮き玉は 15m までは ほぼ正確で、そこからずれやすい。
    accuracy: loft
      ? clamp(0.97 - Math.max(0, length - 15) / 40, 0.5, 0.97)
      : clamp(1 - Math.max(0, length - 15) / 30, 0.3, 1),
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
  const samples = samplesOf(owner, to, speed);
  return {
    from: { x: owner.x, y: owner.y },
    to,
    receiverId: owner.id,
    through: true,
    loft: false,
    ballTime: dist(owner, to) / speed,
    samples,
    split: samples.length,
    arrive: dist(owner, to) / speed,
    settle: 0,
    accuracy: 1,
    progress: progressOf(scene, owner.teamId, owner, to),
    offside: false,
  };
}

// 持ち主から to へのパスを評価する。loft は浮き玉（フワッと）。
export function evaluatePass(
  scene: Scene,
  ownerId: string,
  target: Point,
  weights: Weights,
  ph: Physics = kidPhysics,
  loft = false,
  receiverId?: string,
): PassEval | null {
  const plan = planPass(
    scene,
    ownerId,
    target,
    ph,
    undefined,
    loft,
    receiverId,
  );
  if (!plan) return null;
  const team = players(scene).find((p) => p.id === ownerId)?.teamId;
  const opponents = players(scene).filter((p) => p.teamId !== team);
  let path = Infinity,
    cutter: Point | null = null;
  for (const d of opponents) {
    const m = pathMargin(plan, d, ph);
    if (m < path) {
      path = m;
      cutter = d;
    }
  }
  // 受ける場所：ボールと受け手がそろう時間に、相手が先に着けるか。
  const end = Math.min(
    Infinity,
    ...opponents.map((d) => endMargin(plan, d, ph)),
  );
  const { safety, room } = safetyOf(plan, path, end);
  const { progress, offside } = plan;
  // とられたときの きけん：通り道で とられそうなら その場所（相手に いちばん近い通り道の点）、
  // そうでなければ受ける場所で とられるとして、そこが自分のゴールに近いほど危ない。
  const lost =
    cutter && path < end ? nearestOnPath(plan.from, plan.to, cutter) : plan.to;
  const right = attacksRight(team!, scene.homeAttacksRight);
  const risk = (1 - safety) * fieldValue(lost, scene.pitch, !right);
  const score = offside
    ? 0
    : Math.max(
        0,
        weights.safety * safety +
          weights.progress * progress +
          weights.room * room -
          weights.risk * risk,
      );
  return {
    to: plan.to,
    receiverId: plan.receiverId,
    through: plan.through,
    loft: plan.loft,
    safety,
    progress,
    room,
    risk,
    offside,
    score,
  };
}
// 線分 a→b の上で、点 p に いちばん近い点。
function nearestOnPath(a: Point, b: Point, p: Point): Point {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const u = len2 > 0 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2) : 0;
  return { x: a.x + u * dx, y: a.y + u * dy };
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
// loft のとき、それぞれの先に浮き玉（フワッと）の候補も入れる。
export function giveCandidates(
  scene: Scene,
  ownerId: string,
  ph: Physics = kidPhysics,
  loft = false,
): PassEval[] {
  const seen: PassEval[] = [];
  for (const t of giveTargets(scene, ownerId))
    for (const l of loft ? [false, true] : [false]) {
      const e = evaluatePass(scene, ownerId, t, giveWeights, ph, l);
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
  loft = false,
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
      const e = evaluateReceive(scene, ownerId, receiverId, p, ph, loft);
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
  loft = false, // フワッと あり：出し手は コロコロ と フワッと の 点が高いほうを使う
): PassEval | null {
  const pieces = scene.pieces.map((q) =>
    q.id === receiverId ? { ...q, x: p.x, y: p.y } : q,
  );
  let best: PassEval | null = null;
  for (const l of loft ? [false, true] : [false]) {
    const e = evaluatePass(
      { ...scene, pieces },
      ownerId,
      p,
      receiveWeights,
      ph,
      l,
    );
    // 別の味方の足もとになってしまう場所は、その選手が受ける位置として数えない。
    if (e && e.receiverId === receiverId && (!best || e.score > best.score))
      best = e;
  }
  return best;
}

// スペース：走りこむ選手 runnerId が p へ走り、そこへ ownerId がパスを出す（スルーパス）。
// 走る時間・相手が着く時間・パスの通り道は、パスの評価と同じ計算。受け手は走りこむ選手に決める。
export function evaluateRun(
  scene: Scene,
  ownerId: string,
  runnerId: string,
  p: Point,
  ph: Physics = kidPhysics,
  loft = false,
): PassEval | null {
  let best: PassEval | null = null;
  for (const l of loft ? [false, true] : [false]) {
    const e = evaluatePass(scene, ownerId, p, runWeights, ph, l, runnerId);
    if (e && (!best || e.score > best.score)) best = e;
  }
  return best;
}
// スペース：走りこむ選手が届く範囲の、格子状の場所。
export function runCandidates(
  scene: Scene,
  ownerId: string,
  runnerId: string,
  reachM: number,
  ph: Physics = kidPhysics,
  loft = false,
): PassEval[] {
  const start = scene.pieces.find((p) => p.id === runnerId);
  if (!start?.teamId) return [];
  const sign = attacksRight(start.teamId, scene.homeAttacksRight) ? 1 : -1;
  const others = scene.pieces.filter(
    (p) => p.kind === 'PLAYER' && p.id !== runnerId,
  );
  const out: PassEval[] = [];
  const step = gridStepM(reachM);
  for (let dx = -reachM; dx <= reachM + 1e-9; dx += step)
    for (let dy = -reachM; dy <= reachM + 1e-9; dy += step) {
      if (dx * dx + dy * dy > reachM * reachM + 1e-6) continue;
      // 走りこむ先は、横か前（うしろへは 2m まで）。
      if (sign * dx < -2) continue;
      const p = { x: start.x + dx, y: start.y + dy };
      if (!onPitch(p, scene.pitch) || others.some((o) => dist(o, p) < 2))
        continue;
      const e = evaluateRun(scene, ownerId, runnerId, p, ph, loft);
      if (e) out.push(e);
    }
  return out;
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
export type Strength = 'SAFE' | 'FORWARD' | 'ROOM' | 'LOFT';
export type Weakness = 'RISKY' | 'BACKWARD' | 'PRESSED' | 'OFFSIDE' | 'DANGER';
export function reasons(e: PassEval): {
  strengths: Strength[];
  weaknesses: Weakness[];
} {
  if (e.offside) return { strengths: [], weaknesses: ['OFFSIDE'] };
  const strengths: Strength[] = [];
  const weaknesses: Weakness[] = [];
  if (e.safety >= 0.75) strengths.push('SAFE');
  // 浮き玉で、相手の頭の上を こえて通る。
  if (e.loft && e.safety >= 0.5) strengths.push('LOFT');
  if (e.progress >= 0.6) strengths.push('FORWARD');
  if (e.room >= 0.6) strengths.push('ROOM');
  if (e.safety < 0.5) weaknesses.push('RISKY');
  if (e.progress < 0.3) weaknesses.push('BACKWARD');
  if (e.room < 0.3) weaknesses.push('PRESSED');
  if (e.risk >= 0.2) weaknesses.push('DANGER');
  return { strengths, weaknesses };
}
