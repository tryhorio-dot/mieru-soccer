import type { BoardPiece, Point } from '../board/model';
import { onPitch } from '../board/overlays';
import type { Graded, PassPlan, Physics, Scene } from './evaluate';
import {
  endMargin,
  giveTargets,
  gridStepM,
  kidPhysics,
  offsideIdsOf,
  pathMargin,
  planDribble,
  planPass,
  safetyOf,
} from './evaluate';
import type { AltKind, Alternative } from './evaluate';

// まもる の採点。設計は docs/quiz-scoring-design.md「4.4」と「10」。
// 「相手の攻めの こわさ」が、守る選手が動くことでどれだけ下がるかで点数をつける。

export interface DefendEval {
  to: Point; // 守る選手が動く先
  cut: number; // パスを けす（大事なパスほど重く、けせた分）0〜1
  quick: number; // はやく いける（遠いほど、着くまでにパスを出される）0〜1
  cover: number; // うしろも あんしん（動いたことで ほかのパスが通りやすくならない）0〜1
  offside: false; // まもる位置に オフサイドはない（ほかの採点とそろえるため）
  score: number; // こわさが下がった割合 × はやく いける（0〜1）
}

// Math.hypot より速く、ブラウザによる差も出ない（採点では何万回も呼ぶため）。
const dist = (a: Point, b: Point) => {
  const dx = a.x - b.x,
    dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};
const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));

// 相手の攻めの1つ（パスかドリブル）と、動かさない相手（守備）に対する余裕。
interface Threat {
  plan: PassPlan;
  dribble: boolean;
  path: number; // 動かす選手を除いた相手の、通り道での余裕
  end: number; // 動かす選手を除いた相手の、受ける場所での余裕
  press: number; // 動かす選手を除いた相手の、ボールを持つ選手へのプレッシャー（0〜1）
  free: number; // 動かす選手が関わらないときの こわさ
}

export interface DefendModel {
  ph: Physics;
  owner: Point;
  start: Point;
  threats: Threat[];
  before: number[]; // 動く前の、攻めごとの こわさ
  total: number; // 動く前の こわさ（まとめた値）
}

// 点 p と、a から b への線分の距離。
function segmentDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const u = len2 > 0 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2) : 0;
  return dist(p, { x: a.x + u * dx, y: a.y + u * dy });
}

// ボールを持つ選手のすぐ近くにいると、パスが乱れやすい（1.5m で いちばん強く、5m で なくなる）。
const pressOn = (owner: Point, d: Point) => clamp((5 - dist(owner, d)) / 3.5);

// 攻め1つの こわさ：とおる かくりつ × まえへの すすみ（受けたあとの よゆうで少し上下する）。
function valueOf(t: Threat, path: number, end: number, press: number) {
  const { safety, room } = safetyOf(t.plan, path, end);
  return safety * (1 - 0.35 * press) * t.plan.progress * (0.6 + 0.4 * room);
}
function threatValue(t: Threat, mover: Point, m: DefendModel): number {
  if (t.plan.offside) return 0;
  // 通り道から遠くて、ほかの相手より先に着けないときは、通り道の計算を省く（速さのため）。
  const last = t.plan.samples[t.plan.samples.length - 1];
  const reachable =
    last &&
    m.ph.reactionS +
      Math.max(0, segmentDist(mover, m.owner, t.plan.to) - m.ph.reachM) /
        m.ph.runMs -
      last.t <
      t.path;
  const moverEnd = endMargin(t.plan, mover, m.ph);
  const moverPress = t.dribble ? 0 : pressOn(m.owner, mover);
  // 動かす選手が、この攻めに まったく関わらないときは、先に計算した値を使う（速さのため。結果は同じ）。
  if (!reachable && moverEnd >= t.end && moverPress <= t.press) return t.free;
  const path = reachable
    ? Math.min(t.path, pathMargin(t.plan, mover, m.ph))
    : t.path;
  return valueOf(
    t,
    path,
    Math.min(t.end, moverEnd),
    Math.max(t.press, moverPress),
  );
}

// こわさをまとめる：いちばん こわい攻めを重く、ほかの攻めの数も少し数える。
function totalOf(values: readonly number[]): number {
  // 上から3つだけ使う（並べかえずに探す。速さのため）。
  let a = 0,
    b = 0,
    c = 0;
  for (const v of values)
    if (v > a) [a, b, c] = [v, a, b];
    else if (v > b) [b, c] = [v, b];
    else if (v > c) c = v;
  return a + 0.25 * (b + c);
}

// ボールを持つ選手の攻め（パスとドリブル）の計画。守る選手が だれでも同じなので、
// 同じ場面（pieces が同じ配列）なら覚えておいて使い回す（問題づくりで守る選手を何人か試すため）。
type Plans = { plan: PassPlan; dribble: boolean }[];
const planCache = new WeakMap<readonly BoardPiece[], Map<string, Plans>>();
// loft（フワッと あり）のときは、浮き玉のパスも相手の攻めに入れる。
function plansOf(
  scene: Scene,
  owner: BoardPiece,
  ph: Physics,
  loft: boolean,
): Plans {
  let byOwner = planCache.get(scene.pieces);
  if (!byOwner) planCache.set(scene.pieces, (byOwner = new Map()));
  const key =
    owner.id +
    ':' +
    scene.homeAttacksRight +
    ':' +
    loft +
    ':' +
    JSON.stringify(ph);
  const hit = byOwner.get(key);
  if (hit) return hit;
  const offsideIds = offsideIdsOf(scene, owner.teamId!);
  const plans: Plans = [];
  for (const t of giveTargets(scene, owner.id))
    for (const l of loft ? [false, true] : [false]) {
      const plan = planPass(scene, owner.id, t, ph, offsideIds, l);
      if (plan) plans.push({ plan, dribble: false });
    }
  // ドリブル：前へ 6m（まっすぐ・ななめ）。
  const sign = (owner.teamId === 'HOME') === scene.homeAttacksRight ? 1 : -1;
  for (const side of [-4, 0, 4]) {
    const to = { x: owner.x + sign * 6, y: owner.y + side };
    if (!onPitch(to, scene.pitch)) continue;
    const plan = planDribble(scene, owner.id, to, ph);
    if (plan) plans.push({ plan, dribble: true });
  }
  byOwner.set(key, plans);
  return plans;
}

// 場面から、まもるの採点に使う計算の元を作る（守る選手の位置に関係なく決まる部分）。
// オフサイドの位置は、はじめの場面で決める（守る選手が上がって相手をオフサイドにする、は扱わない）。
export function defendModel(
  scene: Scene,
  ownerId: string,
  playerId: string,
  ph: Physics = kidPhysics,
  loft = false,
): DefendModel | null {
  const players = scene.pieces.filter(
    (p) => p.kind === 'PLAYER' && p.teamId && onPitch(p, scene.pitch),
  );
  const owner = players.find((p) => p.id === ownerId);
  const mover = players.find((p) => p.id === playerId);
  if (!owner?.teamId || !mover || mover.teamId === owner.teamId) return null;
  const others = players.filter(
    (p) => p.teamId !== owner.teamId && p.id !== playerId,
  );
  const plans = plansOf(scene, owner, ph, loft);
  const threats: Threat[] = plans.map(({ plan, dribble }) => {
    const t: Threat = {
      plan,
      dribble,
      path: Math.min(Infinity, ...others.map((d) => pathMargin(plan, d, ph))),
      end: Math.min(Infinity, ...others.map((d) => endMargin(plan, d, ph))),
      press: dribble ? 0 : Math.max(0, ...others.map((d) => pressOn(owner, d))),
      free: 0,
    };
    t.free = valueOf(t, t.path, t.end, t.press);
    return t;
  });
  const m: DefendModel = {
    ph,
    owner: { x: owner.x, y: owner.y },
    start: { x: mover.x, y: mover.y },
    threats,
    before: [],
    total: 0,
  };
  m.before = threats.map((t) => threatValue(t, m.start, m));
  m.total = totalOf(m.before);
  return m.total > 0 ? m : null;
}

// 守る選手が p に動いたあと、相手が いちばん こわい攻め（答えたあとの動きで見せる）。
export function topThreat(m: DefendModel, p: Point): PassPlan | null {
  let best: { plan: PassPlan; v: number } | null = null;
  for (const t of m.threats) {
    const v = threatValue(t, p, m);
    if (!best || v > best.v) best = { plan: t.plan, v };
  }
  return best?.plan ?? null;
}

// 守る選手が p に動いたときの評価。
export function evaluateDefend(m: DefendModel, p: Point): DefendEval {
  const after = m.threats.map((t) => threatValue(t, p, m));
  const top = Math.max(...m.before);
  let cut = 0,
    cutMax = 0,
    open = 0;
  m.before.forEach((b, i) => {
    // 大事な（こわい）攻めを けすほど重く数える。全部けしたときを 1 とする。
    cut += Math.max(0, b - after[i]) * (b / top);
    cutMax += b * (b / top);
    // 動いたことで通りやすくなった攻め（こわくなった攻めほど重く）。
    open += Math.max(0, after[i] - b) * Math.min(1, after[i] / top);
  });
  // 着くまでの時間：反応の時間をこえると、1秒ごとに 0.22 ずつ、パスを出されやすくなる。
  const t = dist(m.start, p) / m.ph.runMs;
  const quick = clamp(1 - 0.22 * Math.max(0, t - m.ph.reactionS), 0.3, 1);
  const lower = clamp((m.total - totalOf(after)) / m.total);
  return {
    to: p,
    cut: clamp(cut / cutMax),
    quick,
    // いちばん こわい攻めと同じくらいの こわさが新しく生まれたら 0。
    cover: 1 - clamp(open / top),
    offside: false,
    score: lower * quick,
  };
}

// 守る選手が動ける範囲の、格子状の場所。
export function defendCandidates(
  m: DefendModel,
  pieces: readonly BoardPiece[],
  pitch: Scene['pitch'],
  playerId: string,
  reachM: number,
): DefendEval[] {
  const others = pieces.filter((p) => p.kind === 'PLAYER' && p.id !== playerId);
  const out: DefendEval[] = [];
  const step = gridStepM(reachM);
  for (let dx = -reachM; dx <= reachM + 1e-9; dx += step)
    for (let dy = -reachM; dy <= reachM + 1e-9; dy += step) {
      // Math.hypot はブラウザ（エンジン）ごとに最後の桁が違い、ふちの点が入ったり入らなかったりする。
      // 同じ seed から必ず同じ問題を作るため、四則演算だけで判定する。
      if (dx * dx + dy * dy > reachM * reachM + 1e-6) continue;
      const p = { x: m.start.x + dx, y: m.start.y + dy };
      if (!onPitch(p, pitch) || others.some((o) => dist(o, p) < 2)) continue;
      out.push(evaluateDefend(m, p));
    }
  return out;
}

// 「ほかの こたえ」：A ボールに よせる／B だいじな パスを けす／C バランス（いちばん点が高い）。
export function defendAlternatives(
  items: readonly DefendEval[],
  owner: Point,
): Alternative<DefendEval>[] {
  if (!items.length) return [];
  const best = Math.max(...items.map((e) => e.score));
  if (best <= 0) return [];
  const good = items.filter((e) => e.score >= best * 0.6);
  const pickBy = (
    pool: readonly DefendEval[],
    key: (e: DefendEval) => number,
  ) =>
    pool.reduce<DefendEval | null>(
      (a, b) => (!a || key(b) > key(a) + 1e-9 ? b : a),
      null,
    );
  // いちばん良い場所（バランス）は必ず入れ、ほかは そこから 4m 以上はなれたものだけ（動ける範囲がせまいため）。
  const picked: [AltKind, DefendEval][] = [];
  for (const [kind, e] of [
    ['BALANCE', pickBy(items, (e) => e.score)],
    ['PRESS', pickBy(good, (e) => -dist(e.to, owner) + e.score * 0.01)],
    ['CUT', pickBy(good, (e) => e.cut + e.score * 0.01)],
  ] as const) {
    if (!e || picked.some(([, o]) => dist(o.to, e.to) < 4)) continue;
    picked.push([kind, e]);
  }
  // 見せる順は A ボールに よせる／B だいじな パスを けす／C バランス。
  const order: AltKind[] = ['PRESS', 'CUT', 'BALANCE'];
  const out: Alternative<DefendEval>[] = picked
    .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
    .map(([kind, e]) => {
      const points = Math.round((e.score / best) * 100);
      return {
        ...e,
        points,
        rating: points >= 85 ? 'GREAT' : points >= 60 ? 'GOOD' : 'TRY',
        kind,
      };
    });
  return out;
}

// 解説の言葉に使う、よいところ・気をつけるところ。
export type DefendStrength = 'CUT' | 'QUICK' | 'COVER';
export type DefendWeakness = 'MISS' | 'FAR' | 'OPENS';
export function defendReasons(e: DefendEval): {
  strengths: DefendStrength[];
  weaknesses: DefendWeakness[];
} {
  const strengths: DefendStrength[] = [];
  const weaknesses: DefendWeakness[] = [];
  if (e.cut >= 0.35) strengths.push('CUT');
  if (e.quick >= 0.9) strengths.push('QUICK');
  if (e.cover >= 0.85 && e.cut >= 0.15) strengths.push('COVER');
  if (e.cut < 0.15) weaknesses.push('MISS');
  if (e.quick < 0.75) weaknesses.push('FAR');
  if (e.cover < 0.5) weaknesses.push('OPENS');
  return { strengths, weaknesses };
}

export type GradedDefend = Graded<DefendEval>;
