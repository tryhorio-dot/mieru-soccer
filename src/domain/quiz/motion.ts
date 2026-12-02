import type { BoardPiece, Point } from '../board/model';
import type { PassPlan, Physics, Scene } from './evaluate';
import { defenderTime, kidPhysics } from './evaluate';

// 答えたあとに見せる「動き」（アニメーション）。採点と同じ時間の計算から作る。
// 設計は docs/quiz-scoring-design.md「11」。画面やブラウザに依存しない。

export interface Key {
  t: number; // 秒（実際の時間。見せるときは ゆっくりにする）
  x: number;
  y: number;
}
export interface Motion {
  duration: number; // いちばん最後の動きが終わる時間（秒）
  tracks: { id: string; keys: Key[] }[]; // 選手ごとの位置の変化
  ball: (Key & { h: number })[]; // ボール（h は浮き玉の高さ 0〜1）
  outcome: 'PASS' | 'CUT'; // とおった／とられた
  at: Point; // 受けた（とられた）場所
  cutById: string | null;
  kickAt: number; // ボールが動き出す時間（まもる では守る選手が先に動く）
}

const dist = (a: Point, b: Point) => {
  const dx = a.x - b.x,
    dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};
const lerp = (a: Point, b: Point, u: number) => ({
  x: a.x + (b.x - a.x) * u,
  y: a.y + (b.y - a.y) * u,
});

// 時刻 t の位置（keys の間をまっすぐ結ぶ）。
export function at(keys: readonly Key[], t: number): Point {
  if (!keys.length) return { x: 0, y: 0 };
  if (t <= keys[0].t) return { x: keys[0].x, y: keys[0].y };
  for (let i = 1; i < keys.length; i++)
    if (t <= keys[i].t) {
      const a = keys[i - 1],
        b = keys[i];
      return lerp(a, b, b.t > a.t ? (t - a.t) / (b.t - a.t) : 1);
    }
  const last = keys[keys.length - 1];
  return { x: last.x, y: last.y };
}
// 時刻 t のボールの位置と高さ。
export function ballAt(m: Motion, t: number): Point & { h: number } {
  const p = at(m.ball, t);
  const keys = m.ball;
  let h = 0;
  for (let i = 1; i < keys.length; i++)
    if (t >= keys[i - 1].t && t <= keys[i].t) {
      const a = keys[i - 1],
        b = keys[i];
      const u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
      h = a.h + (b.h - a.h) * u;
    }
  return { ...p, h };
}

// 選手が from から to へ、start 秒に動き出して走る（反応の時間のあと）。
function run(
  from: Point,
  to: Point,
  start: number,
  ph: Physics,
  stopShort = 0,
): Key[] {
  const d = Math.max(0, dist(from, to) - stopShort);
  const end = d > 0 ? lerp(from, to, d / dist(from, to)) : from;
  const p = { x: from.x, y: from.y };
  return [
    { t: 0, ...p },
    { t: start, ...p },
    { t: start + d / ph.runMs, x: end.x, y: end.y },
  ];
}

// パス（またはドリブル）1本の動き。kickAt 秒にボールが動き出す。
// 相手は、いちばん先にボールに さわれそうな ひとり（とられるなら、とった相手）が走る。
export function passMotion(
  scene: Scene,
  plan: PassPlan,
  ph: Physics = kidPhysics,
  kickAt = 0,
): Motion {
  const owner = scene.pieces.find(
    (p) => dist(p, plan.from) < 1e-6 && p.kind === 'PLAYER',
  );
  const team = owner?.teamId;
  const opponents = scene.pieces.filter(
    (p) => p.kind === 'PLAYER' && p.teamId && p.teamId !== team,
  );
  const late = plan.loft ? ph.loftReactionS : ph.reactionS;
  // 相手ごとに、いちばん早くボールに さわれる場所と、その余裕。
  let best: {
    d: BoardPiece;
    point: Point;
    margin: number;
    ballT: number;
  } | null = null;
  for (const d of opponents) {
    plan.samples.forEach((s, i) => {
      const reaction = i >= plan.split ? late : ph.reactionS;
      const margin = defenderTime(d, s, ph, reaction) - s.t;
      if (!best || margin < best.margin)
        best = { d, point: { x: s.x, y: s.y }, margin, ballT: s.t };
    });
    const margin = defenderTime(d, plan.to, ph, late) - plan.arrive;
    if (!best || margin < best.margin)
      best = { d, point: plan.to, margin, ballT: plan.arrive };
  }
  const chaser = best as {
    d: BoardPiece;
    point: Point;
    margin: number;
    ballT: number;
  } | null;
  const cut = !!chaser && chaser.margin < 0;
  const end = cut ? chaser.point : plan.to;
  const endT = kickAt + (cut ? chaser.ballT : plan.ballTime);
  // ボール：まっすぐ進む。浮き玉は、まん中で いちばん高い。
  const length = dist(plan.from, plan.to);
  const reached = dist(plan.from, end);
  const ball: Motion['ball'] = [];
  const steps = plan.loft ? 12 : 1;
  for (let i = 0; i <= steps; i++) {
    const u = (i / steps) * (length > 0 ? reached / length : 1);
    const p = lerp(plan.from, plan.to, u);
    ball.push({
      t: kickAt + (endT - kickAt) * (i / steps),
      ...p,
      h: plan.loft ? 4 * u * (1 - u) : 0,
    });
  }
  ball.unshift({ t: 0, ...plan.from, h: 0 });
  const tracks: Motion['tracks'] = [];
  // 受け手：受ける場所へ走る（足もとのパスは その場で待つ）。ドリブルはボールと一緒に動く。
  const receiver = scene.pieces.find((p) => p.id === plan.receiverId);
  if (receiver && receiver.id !== owner?.id && plan.through)
    tracks.push({
      id: receiver.id,
      keys: run(receiver, plan.to, kickAt, ph),
    });
  if (owner && receiver?.id === owner.id)
    tracks.push({
      id: owner.id,
      keys: [
        { t: 0, ...plan.from },
        { t: kickAt, ...plan.from },
        { t: endT, ...end },
      ],
    });
  // いちばん先にボールに さわれそうな相手：反応の時間のあと、その場所へ走る（足が届く所で止まる）。
  if (chaser) {
    const reaction =
      chaser.point === plan.to || plan.loft ? late : ph.reactionS;
    tracks.push({
      id: chaser.d.id,
      keys: run(chaser.d, chaser.point, kickAt + reaction, ph, ph.reachM * 0.6),
    });
  }
  const duration = Math.max(
    endT,
    ...tracks.map((tr) => tr.keys[tr.keys.length - 1].t),
  );
  return {
    duration,
    tracks,
    ball,
    outcome: cut ? 'CUT' : 'PASS',
    at: end,
    cutById: cut ? chaser!.d.id : null,
    kickAt,
  };
}

// 守る選手が先に動いてから（start → to）、相手が攻める動き。
export function withMove(
  m: Motion,
  id: string,
  from: Point,
  to: Point,
): Motion {
  const keys: Key[] = [
    { t: 0, ...from },
    { t: m.kickAt, ...to },
  ];
  const own = m.tracks.find((tr) => tr.id === id);
  // 守る選手が、そのあと ボールを追う動きも続ける。
  const after = own ? own.keys.filter((k) => k.t > m.kickAt) : [];
  return {
    ...m,
    tracks: [
      ...m.tracks.filter((tr) => tr.id !== id),
      { id, keys: [...keys, ...after] },
    ],
  };
}

// オフサイド（パスつき）の動き：ボールが to へ進み、受ける選手が そこへ走る（相手は動かない）。
export function offsideMotion(
  from: Point,
  receiver: Point & { id: string },
  to: Point,
  loft: boolean,
  ph: Physics = kidPhysics,
): Motion {
  const speed = loft ? ph.loftMs : ph.ballMs;
  const ballTime = dist(from, to) / speed;
  const steps = loft ? 12 : 1;
  const ball: Motion['ball'] = [{ t: 0, x: from.x, y: from.y, h: 0 }];
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    ball.push({
      t: ballTime * u,
      ...lerp(from, to, u),
      h: loft ? 4 * u * (1 - u) : 0,
    });
  }
  const keys = run(receiver, to, 0, ph);
  return {
    duration: Math.max(ballTime, keys[keys.length - 1].t),
    tracks: [{ id: receiver.id, keys }],
    ball,
    outcome: 'PASS',
    at: to,
    cutById: null,
    kickAt: 0,
  };
}
