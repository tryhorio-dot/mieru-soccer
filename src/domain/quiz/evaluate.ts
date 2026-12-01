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
export interface Graded extends PassEval {
  points: number; // いちばん良い選択肢を 100 とした点数（大人向けに表示）
  rating: Rating;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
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
  return clamp(0.03 + 0.97 * forward ** 2 * (1 - 0.55 * side ** 1.5));
}

const attacksRight = (team: TeamId, homeAttacksRight: boolean) =>
  (team === 'HOME') === homeAttacksRight;

// 持ち主から to へのパスを評価する。受け手は、いちばん早く着ける味方。
// 味方の足もと（2.5m 以内）を選んだときは、その味方の位置へのパスにする。
export function evaluatePass(
  scene: Scene,
  ownerId: string,
  target: Point,
  weights: Weights,
  ph: Physics = kidPhysics,
): PassEval | null {
  const all = players(scene);
  const owner = all.find((p) => p.id === ownerId);
  if (!owner?.teamId) return null;
  const team = owner.teamId;
  const mates = all.filter((p) => p.teamId === team && p.id !== owner.id);
  const opponents = all.filter((p) => p.teamId !== team);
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
  const ballTime = length / ph.ballMs;
  // 通り道：1m ごとに、相手がボールより先に着けるか（足が届く 1.5m より細かく見る）。
  let pathMargin = Infinity;
  const steps = Math.max(1, Math.ceil(length));
  for (let i = 1; i < steps; i++) {
    const s = (i / steps) * length;
    const p = {
      x: owner.x + ((to.x - owner.x) * s) / length,
      y: owner.y + ((to.y - owner.y) * s) / length,
    };
    for (const d of opponents)
      pathMargin = Math.min(pathMargin, defenderTime(d, p, ph) - s / ph.ballMs);
  }
  // 受ける場所：ボールと受け手がそろう時間に、相手が先に着けるか。
  const arrive = Math.max(ballTime, recvTime);
  const endMargin = Math.min(
    Infinity,
    ...opponents.map((d) => defenderTime(d, to, ph) - arrive),
  );
  // 長いパスはずれやすい（15m までは正確、そこから下がる）。
  const accuracy = clamp(1 - Math.max(0, length - 15) / 30, 0.3, 1);
  const margin = Math.min(pathMargin, endMargin);
  const safety = (1 / (1 + Math.exp(-margin / 0.2))) * accuracy;
  const right = attacksRight(team, scene.homeAttacksRight);
  const gain =
    fieldValue(to, scene.pitch, right) - fieldValue(owner, scene.pitch, right);
  const progress = clamp((gain + 0.15) / 0.5);
  const room = clamp(endMargin / 1.5);
  // オフサイド：パスの瞬間に、受け手がオフサイドの位置にいる。
  const line = offsideLines(
    scene.pieces,
    scene.pitch,
    scene.homeAttacksRight,
    false,
  ).find((l) => l.attackingTeam === team);
  const offside = !!line?.offsideIds.includes(receiver.id);
  const score = offside
    ? 0
    : weights.safety * safety +
      weights.progress * progress +
      weights.room * room;
  return {
    to,
    receiverId: receiver.id,
    through: !feet,
    safety,
    progress,
    room,
    offside,
    score,
  };
}

// いちばん良い選択肢を 100 として、◎（85以上）○（60以上）△ に分ける。
export function grade(item: PassEval, best: number): Graded {
  const points = best > 0 ? Math.round((item.score / best) * 100) : 0;
  return {
    ...item,
    points,
    rating: points >= 85 ? 'GREAT' : points >= 60 ? 'GOOD' : 'TRY',
  };
}

// パスを だす：味方の足もとと、味方の前のスペース（スルーパス）の候補。
export function giveCandidates(
  scene: Scene,
  ownerId: string,
  ph: Physics = kidPhysics,
): PassEval[] {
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
  const seen: PassEval[] = [];
  for (const t of targets) {
    if (!onPitch(t, scene.pitch)) continue;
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
      if (Math.hypot(dx, dy) > reachM) continue;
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
export type AltKind = 'SAFE' | 'FORWARD' | 'BALANCE';
export interface Alternative extends Graded {
  kind: AltKind;
}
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
