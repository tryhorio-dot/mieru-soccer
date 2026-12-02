import type {
  BoardPiece,
  FormationPoint,
  PieceAppearance,
  PitchFormat,
  Point,
  TeamId,
} from '../board/model';
import { initialPieces } from '../board/model';
import type { PassSettings } from '../board/pass-lanes';
import { passLanes } from '../board/pass-lanes';
import { offsideAvailable, offsideLines, onPitch } from '../board/overlays';
import type { Quiz, QuizRule } from './quiz';
import { judgeQuiz, movableIds, validQuiz } from './quiz';
import type { PassEval } from './evaluate';
import {
  alternatives,
  gridStepM,
  maxLoftM,
  minLoftM,
  reachM,
} from './evaluate';
import { isDefendEval, quizCandidates, rateAnswer } from './score';
import type { DefendEval } from './defend';
import { defendAlternatives } from './defend';

// もんだいモードの問題を、人数制ごとにその場で作る。
// 同じ seed からは必ず同じ問題ができる（テストと「もう一度」のため）。

export type Rng = () => number;
// 小さく速い疑似乱数（mulberry32）。暗号用ではない。
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface QuizSetup {
  pitch: PitchFormat;
  // その人数制で使えるフォーメーション（人数はGKを含む）
  formations: readonly (readonly FormationPoint[])[];
  pass: PassSettings;
  appearance: PieceAppearance;
}

export interface QuizText {
  question: (rule: QuizRule) => string;
  hint: (rule: QuizRule) => string;
}

// Math.hypot は使わない（ブラウザによって最後の桁が違い、同じ seed から違う問題ができるため）。
const dist = (a: Point, b: Point) => {
  const dx = a.x - b.x,
    dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};
const pick = <T>(rng: Rng, items: readonly T[]): T =>
  items[Math.floor(rng() * items.length)];
const between = (rng: Rng, min: number, max: number) =>
  min + rng() * (max - min);
const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

// コマどうしの最小の間隔。スマホの縦・横でもコマ（直径約32px）がほぼ重ならず、指でつかめる距離。
export function minGapM(pitch: PitchFormat): number {
  return Math.max(3, pitch.widthM * 0.115);
}
export { reachM };
// 空きスペースの問題で、相手から離れていてほしい距離。
export function spaceDistanceM(pitch: PitchFormat): number {
  return Math.max(3, Math.round(pitch.lengthM * 0.06));
}

const isPlayer = (p: BoardPiece) => p.kind === 'PLAYER';
const field = (pieces: readonly BoardPiece[], team: TeamId) =>
  pieces.filter((p) => isPlayer(p) && p.teamId === team && p.role !== 'GK');

export function spaced(
  pieces: readonly BoardPiece[],
  pitch: PitchFormat,
): boolean {
  const gap = minGapM(pitch);
  const players = pieces.filter(isPlayer);
  return players.every((a, i) =>
    players.every((b, j) => j <= i || dist(a, b) >= gap - 1e-9),
  );
}

// ボールが、持ち主以外の選手に重なっていないか（2番目に近い選手まで離れているか）。
export function ballClear(
  pieces: readonly BoardPiece[],
  pitch: PitchFormat,
): boolean {
  const ball = pieces.find((p) => p.kind === 'BALL');
  if (!ball) return false;
  const near = pieces
    .filter(isPlayer)
    .map((p) => dist(p, ball))
    .sort((a, b) => a - b);
  return (near[1] ?? Infinity) >= minGapM(pitch) * 0.5;
}

// 試合らしい場面：フォーメーションを元に、あおが攻め上がり、あかが下がった形に散らす。
// あおは右へ攻める。
export function randomScene(setup: QuizSetup, rng: Rng): BoardPiece[] {
  const { pitch } = setup;
  const L = pitch.lengthM,
    W = pitch.widthM;
  const gap = minGapM(pitch);
  const home = initialPieces(pitch, pick(rng, setup.formations)).filter(
    (p) => p.teamId === 'HOME',
  );
  const away = initialPieces(pitch, pick(rng, setup.formations)).filter(
    (p) => p.teamId === 'AWAY',
  );
  const push = between(rng, 0.05, 0.3) * L,
    drop = between(rng, 0, 0.12) * L;
  const placed: BoardPiece[] = [];
  for (const p of [...home, ...away]) {
    const gk = p.role === 'GK';
    const baseX =
      p.x + (p.teamId === 'HOME' ? push * (gk ? 0.2 : 1) : gk ? 0 : drop);
    let best: BoardPiece = p,
      bestGap = -1;
    for (let attempt = 0; attempt < 30; attempt++) {
      const x = clamp(
        baseX + between(rng, -1, 1) * (gk ? 0.02 : 0.07) * L,
        1,
        L - 1,
      );
      const y = clamp(
        p.y + between(rng, -1, 1) * (gk ? 0.08 : 0.12) * W,
        1,
        W - 1,
      );
      const nearest = Math.min(
        Infinity,
        ...placed.map((q) => dist(q, { x, y })),
      );
      if (nearest > bestGap) {
        best = { ...p, x, y };
        bestGap = nearest;
      }
      if (nearest >= gap) break;
    }
    placed.push(best);
  }
  return [
    ...placed,
    { id: 'ball', kind: 'BALL', label: '', x: L / 2, y: W / 2 },
  ];
}

// ボールを持ち主のななめ前に置く。背番号が隠れないよう少し離し、
// ほかの選手から最も離れる向きを選ぶ（動かす選手をつかみやすくするため）。
export function withBall(
  pieces: readonly BoardPiece[],
  owner: BoardPiece,
  pitch: PitchFormat,
): BoardPiece[] {
  const d = minGapM(pitch) * 0.5;
  const others = pieces.filter((p) => isPlayer(p) && p.id !== owner.id);
  const spots = [
    [1, -1],
    [1, 1],
    [-1, -1],
    [-1, 1],
  ]
    .map(([sx, sy]) => ({ x: owner.x + sx * d, y: owner.y + sy * d }))
    .filter((p) => onPitch(p, pitch));
  const room = (p: Point) =>
    Math.min(Infinity, ...others.map((o) => dist(o, p)));
  const ball = spots.reduce(
    (best, p) => (room(p) > room(best) ? p : best),
    spots[0] ?? { x: owner.x, y: owner.y },
  );
  return pieces.map((p) => (p.kind === 'BALL' ? { ...p, ...ball } : p));
}

function moved(pieces: readonly BoardPiece[], id: string, to: Point) {
  return pieces.map((p) => (p.id === id ? { ...p, x: to.x, y: to.y } : p));
}

// 動かす選手の答えになる位置を、はじめの位置から近い順に探す。
// 小さく動かしただけの答えや、ほかのコマと重なる答えは数えない。
// 点数の問題の答え（◎）と、そのときの フワッと の選び方（パスを だす）。
export function findAnswer(quiz: Quiz): { point: Point; loft: boolean } | null {
  return scoredSolution(quiz);
}

export function findSolution(quiz: Quiz): Point | null {
  const { scene, rule } = quiz;
  const pitch = scene.pitch;
  const gap = minGapM(pitch);
  if (rule.type === 'IS_OFFSIDE') return null;
  if (
    rule.type === 'PASS_GIVE' ||
    rule.type === 'PASS_RECEIVE' ||
    rule.type === 'DEFEND' ||
    rule.type === 'RUN_SPACE'
  )
    return scoredSolution(quiz)?.point ?? null;
  if (rule.type === 'FIND_SPACE') {
    const players = scene.pieces.filter((p) => isPlayer(p) && p.teamId);
    let best: Point | null = null,
      bestScore = -Infinity;
    for (let x = 1; x < pitch.lengthM; x += 1)
      for (let y = 1; y < pitch.widthM; y += 1) {
        const point = { x, y };
        const own = Math.min(
          ...players
            .filter((p) => p.teamId === rule.teamId)
            .map((p) => dist(p, point)),
        );
        const other = Math.min(
          ...players
            .filter((p) => p.teamId !== rule.teamId)
            .map((p) => dist(p, point)),
        );
        if (own < other && other >= rule.minDistanceM && other > bestScore) {
          best = point;
          bestScore = other;
        }
      }
    return best && judgeQuiz(quiz, scene.pieces, { point: best }) ? best : null;
  }
  const id = movableIds(quiz)[0];
  const start = scene.pieces.find((p) => p.id === id);
  if (!start) return null;
  const others = scene.pieces.filter((p) => p.id !== id);
  const reach = reachM(pitch);
  const candidates: Point[] = [];
  for (let dx = -reach; dx <= reach; dx += 1)
    for (let dy = -reach; dy <= reach; dy += 1) {
      const point = { x: start.x + dx, y: start.y + dy };
      const d = Math.sqrt(dx * dx + dy * dy);
      if (
        d < 2 ||
        d > reach ||
        !onPitch(point, pitch) ||
        others.some((p) => dist(p, point) < gap)
      )
        continue;
      candidates.push(point);
    }
  candidates.sort((a, b) => dist(a, start) - dist(b, start));
  // ぎりぎりの答えではなく、まわり 0.5m に少しずれても正解のままの位置を選ぶ。
  const solves = (point: Point) =>
    onPitch(point, pitch) && judgeQuiz(quiz, moved(scene.pieces, id, point));
  return (
    candidates.find((point) =>
      [
        [0, 0],
        [0.5, 0],
        [-0.5, 0],
        [0, 0.5],
        [0, -0.5],
        [0.5, 0.5],
        [0.5, -0.5],
        [-0.5, 0.5],
        [-0.5, -0.5],
      ].every(([dx, dy]) => solves({ x: point.x + dx, y: point.y + dy })),
    ) ?? null
  );
}

function build(
  setup: QuizSetup,
  id: string,
  pieces: readonly BoardPiece[],
  rule: QuizRule,
  text: QuizText,
): Quiz {
  return {
    id,
    question: text.question(rule),
    hint: text.hint(rule),
    rule,
    scene: {
      pitch: setup.pitch,
      pieces,
      homeAttacksRight: true,
      appearance: setup.appearance,
      pass: { ...setup.pass, ownerId: null },
    },
  };
}

function laneStatus(
  pieces: readonly BoardPiece[],
  setup: QuizSetup,
  ownerId: string,
  targetId: string,
) {
  return passLanes(pieces, setup.pitch, { ...setup.pass, ownerId }).find(
    (lane) => lane.to.id === targetId,
  )?.status;
}

// パスを出す選手と受ける選手。近すぎず、パスが届く距離の組み合わせ。
function passPair(pieces: readonly BoardPiece[], setup: QuizSetup, rng: Rng) {
  const home = field(pieces, 'HOME');
  const owner = pick(rng, home);
  const far = Math.min(setup.pass.maxPassM * 0.8, setup.pitch.lengthM * 0.45);
  const targets = home.filter(
    (p) =>
      p.id !== owner.id &&
      dist(p, owner) >= minGapM(setup.pitch) * 2.5 &&
      dist(p, owner) <= far,
  );
  return targets.length ? { owner, target: pick(rng, targets) } : null;
}

function passReceive(
  setup: QuizSetup,
  rng: Rng,
  id: string,
  text: QuizText,
): Quiz | null {
  const base = randomScene(setup, rng);
  const pair = passPair(base, setup, rng);
  if (!pair) return null;
  const { owner, target } = pair;
  let pieces = withBall(base, owner, setup.pitch);
  // はじめはパスが通らない場面にする。通ってしまうときは、相手をひとり線の上に入れる。
  if (laneStatus(pieces, setup, owner.id, target.id) === 'OPEN') {
    const t = between(rng, 0.4, 0.6);
    const spot = {
      x: owner.x + (target.x - owner.x) * t,
      y: owner.y + (target.y - owner.y) * t,
    };
    const blocker = field(pieces, 'AWAY').sort(
      (a, b) => dist(a, spot) - dist(b, spot),
    )[0];
    if (!blocker) return null;
    pieces = moved(pieces, blocker.id, spot);
  }
  if (!spaced(pieces, setup.pitch)) return null;
  const quiz = build(
    setup,
    id,
    pieces,
    { type: 'PASS_RECEIVE', ownerId: owner.id, playerId: target.id },
    text,
  );
  // はじめの位置は △（60点未満）で、届く範囲に ◎ の場所がある問題だけ出す。
  const candidates = quizCandidates(quiz);
  if (topScore(candidates) < 0.5) return null;
  const start = rateAnswer(quiz, target, candidates);
  if (!start || start.points >= 60) return null;
  return scoredSolution(quiz, candidates) ? quiz : null;
}

// パスを だす：ボールを持つ選手から、性格のちがう良いパスが2つ以上ある場面。
// wantLoft：「フワッと なら通る」場面にする（seed ごとに決める。作り直しても変えない）。
function passGive(
  setup: QuizSetup,
  rng: Rng,
  id: string,
  text: QuizText,
  wantLoft = false,
): Quiz | null {
  const base = randomScene(setup, rng);
  if (!spaced(base, setup.pitch)) return null;
  const owners = field(base, 'HOME').filter(
    (p) => p.x < setup.pitch.lengthM * 0.75,
  );
  if (!owners.length) return null;
  const owner = pick(rng, owners);
  let pieces = withBall(base, owner, setup.pitch);
  // 「フワッと なら通る」場面：前の味方へのコロコロの通り道に、相手をひとり入れる。
  const gap = minGapM(setup.pitch);
  if (wantLoft) {
    const sign = 1; // あおは右へ攻める
    // 受け手は、前にいて、まわりに相手が少ない（落ちる場所に相手が来にくい）味方。
    const free = (m: BoardPiece) =>
      Math.min(Infinity, ...field(pieces, 'AWAY').map((o) => dist(o, m)));
    const mates = field(pieces, 'HOME')
      .filter((m) => {
        const d = dist(m, owner);
        return (
          m.id !== owner.id &&
          sign * (m.x - owner.x) > 3 &&
          // 相手を出し手とも受け手とも コマの間隔以上はなして 間に置ける長さ。
          d >= Math.max(10, gap * 2 + 2) &&
          d <= maxLoftM(setup.pitch) - 2
        );
      })
      .sort((a, b) => free(b) - free(a));
    if (!mates.length) return null;
    const target = mates[0];
    // 出し手の近く（コマの間隔から 1m ほど先）に置く。落ちる場所からは遠いので、
    // 浮き玉なら頭の上を こえられる。
    const length = dist(owner, target);
    const t = (gap + between(rng, 0.2, 1.2)) / length;
    const spot = {
      x: owner.x + (target.x - owner.x) * t,
      y: owner.y + (target.y - owner.y) * t,
    };
    const blocker = field(pieces, 'AWAY').sort(
      (a, b) => dist(a, spot) - dist(b, spot),
    )[0];
    if (!blocker) return null;
    pieces = moved(pieces, blocker.id, spot);
    if (!spaced(pieces, setup.pitch)) return null;
  }
  const quiz = build(
    setup,
    id,
    pieces,
    { type: 'PASS_GIVE', ownerId: owner.id },
    text,
  );
  const candidates = quizCandidates(quiz);
  if (topScore(candidates) < 0.5) return null;
  // 学べるように、◎○の選択肢が2つ以上、△の選択肢も1つ以上ある場面にする。
  const top = topScore(candidates);
  const passes = candidates.filter((c) => !isDefendEval(c)) as PassEval[];
  if (alternatives(passes).filter((a) => a.points >= 60).length < 2)
    return null;
  if (!candidates.some((c) => c.offside || c.score < top * 0.6)) return null;
  const solution = scoredSolution(quiz, candidates);
  // 浮き玉の場面では、◎ の答えが フワッと になる問題だけ出す。
  if (!solution || (wantLoft && !solution.loft)) return null;
  return quiz;
}

// まもる（採点つき）：ボールを持つ相手の近くの守る選手を、いちばん いい 位置へ動かす。
// 30度ごとの向き（cos・sin はブラウザによって最後の桁が違うため、平方根で書いておく）。
const h = Math.sqrt(3) / 2;
const clock: readonly (readonly [number, number])[] = [
  [1, 0],
  [h, 0.5],
  [0.5, h],
  [0, 1],
  [-0.5, h],
  [-h, 0.5],
  [-1, 0],
  [-h, -0.5],
  [-0.5, -h],
  [0, -1],
  [0.5, -h],
  [h, -0.5],
];

function defend(
  setup: QuizSetup,
  rng: Rng,
  id: string,
  text: QuizText,
): Quiz | null {
  const base = randomScene(setup, rng);
  if (!spaced(base, setup.pitch)) return null;
  const owners = field(base, 'HOME').filter(
    (p) => p.x < setup.pitch.lengthM * 0.8,
  );
  if (!owners.length) return null;
  const owner = pick(rng, owners);
  const pieces = withBall(base, owner, setup.pitch);
  // 守る選手は、ボールに近い相手（あか）3人から、動くと こわさを はっきり下げられる人を選ぶ。
  const near = field(pieces, 'AWAY')
    .sort((a, b) => dist(a, owner) - dist(b, owner))
    .slice(0, 3);
  const r = reachM(setup.pitch);
  for (let left = near.length; left > 0; left--) {
    const mover = near.splice(Math.floor(rng() * left), 1)[0];
    const quiz = build(
      setup,
      id,
      pieces,
      { type: 'DEFEND', ownerId: owner.id, playerId: mover.id },
      text,
    );
    // 速さのため：先に いくつかの場所だけで、こわさを はっきり下げられるかを見る。
    let rough = 0;
    for (const k of [2 / 3, 1, 1 / 3])
      for (let a = 0; a < 12 && rough < 0.15; a++) {
        const [ux, uy] = clock[a];
        const p = { x: mover.x + ux * r * k, y: mover.y + uy * r * k };
        if (onPitch(p, setup.pitch))
          rough = Math.max(rough, rateAnswer(quiz, p, [])?.score ?? 0);
      }
    if (rough < 0.15) continue;
    // 速さのため：あらい格子（ふつうの2倍の間かく）で「ほかの こたえ」が2つ以上ありそうかを先に見る。
    const step = gridStepM(r) * 2;
    const others = pieces.filter((p) => isPlayer(p) && p.id !== mover.id);
    const coarse: DefendEval[] = [];
    for (let dx = -r; dx <= r + 1e-9; dx += step)
      for (let dy = -r; dy <= r + 1e-9; dy += step) {
        const p = { x: mover.x + dx, y: mover.y + dy };
        if (
          dx * dx + dy * dy > r * r + 1e-6 ||
          !onPitch(p, setup.pitch) ||
          others.some((o) => dist(o, p) < 2)
        )
          continue;
        const e = rateAnswer(quiz, p, []);
        if (e && isDefendEval(e)) coarse.push(e);
      }
    if (
      defendAlternatives(coarse, owner).filter((a) => a.points >= 60).length < 2
    )
      continue;
    const candidates = quizCandidates(quiz);
    // 学べるように、◎○ の「ほかの こたえ」が2つ以上ある場面にする。
    const alts = defendAlternatives(
      candidates.filter(isDefendEval),
      owner,
    ).filter((a) => a.points >= 60);
    if (alts.length < 2) continue;
    if (scoredSolution(quiz, candidates)) return quiz;
  }
  return null;
}

const topScore = (items: readonly { score: number; offside: boolean }[]) =>
  Math.max(0, ...items.filter((e) => !e.offside).map((e) => e.score));

// 点数の問題の答え（◎）の位置。まわり 0.5m にずれても ◎ のままの位置だけを選ぶ。
// パスを うける・まもる：はじめの位置に近い順／パスを だす：点の高い順。
// パスを だす の答えには、パスの種類（loft：フワッと）もつく。
function scoredSolution(
  quiz: Quiz,
  candidates = quizCandidates(quiz),
): { point: Point; loft: boolean } | null {
  const { rule } = quiz;
  const top = topScore(candidates);
  if (top <= 0) return null;
  const start =
    rule.type === 'PASS_RECEIVE' ||
    rule.type === 'DEFEND' ||
    rule.type === 'RUN_SPACE'
      ? quiz.scene.pieces.find((p) => p.id === rule.playerId)
      : undefined;
  const great = candidates
    .filter((c) => !c.offside && c.score >= top * 0.85)
    .filter((c) => !start || dist(c.to, start) >= 2)
    .sort((a, b) =>
      start ? dist(a.to, start) - dist(b.to, start) : b.score - a.score,
    );
  for (const c of great) {
    const loft = 'loft' in c && c.loft;
    const ok = (p: Point) =>
      onPitch(p, quiz.scene.pitch) &&
      rateAnswer(quiz, p, candidates, loft)?.rating === 'GREAT';
    if (
      [
        [0, 0],
        [0.5, 0],
        [-0.5, 0],
        [0, 0.5],
        [0, -0.5],
        [0.5, 0.5],
        [0.5, -0.5],
        [-0.5, 0.5],
        [-0.5, -0.5],
      ].every(([dx, dy]) => ok({ x: c.to.x + dx, y: c.to.y + dy }))
    )
      return { point: c.to, loft };
  }
  return null;
}

function blockLane(
  setup: QuizSetup,
  rng: Rng,
  id: string,
  text: QuizText,
): Quiz | null {
  const base = randomScene(setup, rng);
  const pair = passPair(base, setup, rng);
  if (!pair) return null;
  const { owner, target } = pair;
  const pieces = withBall(base, owner, setup.pitch);
  // はじめは「とおる（みどり）」のパスを、守る選手が動いてふさぐ。
  if (laneStatus(pieces, setup, owner.id, target.id) !== 'OPEN') return null;
  if (!spaced(pieces, setup.pitch)) return null;
  const mid = {
    x: (owner.x + target.x) / 2,
    y: (owner.y + target.y) / 2,
  };
  const defenders = field(pieces, 'AWAY')
    .sort((a, b) => dist(a, mid) - dist(b, mid))
    .slice(0, 2);
  if (!defenders.length) return null;
  const defender = pick(rng, defenders);
  const quiz = build(
    setup,
    id,
    pieces,
    {
      type: 'BLOCK_LANE',
      ownerId: owner.id,
      targetId: target.id,
      playerId: defender.id,
    },
    text,
  );
  return findSolution(quiz) ? quiz : null;
}

function isOffside(
  setup: QuizSetup,
  rng: Rng,
  id: string,
  text: QuizText,
): Quiz | null {
  const { pitch } = setup;
  const L = pitch.lengthM;
  let pieces = randomScene(setup, rng);
  const home = field(pieces, 'HOME').sort((a, b) => b.x - a.x);
  if (home.length < 2) return null;
  // 前の方の選手を答える選手にし、うしろの味方がボールを持つ。
  const subject = pick(rng, home.slice(0, Math.min(3, home.length - 1)));
  const holders = home.filter((p) => p.x < subject.x - minGapM(pitch));
  if (!holders.length) return null;
  pieces = withBall(pieces, pick(rng, holders), pitch);
  const line = offsideLines(pieces, pitch, true, false).find(
    (l) => l.attackingTeam === 'HOME',
  );
  if (!line) return null;
  // 見て分かる差にする：ちょうど同じライン（セーフ）か、はっきり前・うしろ。
  const clear = Math.max(1.5, L * 0.025);
  const roll = rng();
  const x =
    roll < 0.2
      ? line.x
      : roll < 0.6
        ? line.x + between(rng, clear, clear + 4)
        : line.x - between(rng, clear, clear + 4);
  if (x < 1 || x > L - 1) return null;
  pieces = moved(pieces, subject.id, { x, y: subject.y });
  // 動かしたあとも、選手やボールがラインを変えていないか確かめる。
  const after = offsideLines(pieces, pitch, true, false).find(
    (l) => l.attackingTeam === 'HOME',
  );
  if (!after || Math.abs(after.x - line.x) > 1e-9) return null;
  if (!spaced(pieces, pitch)) return null;
  return build(
    setup,
    id,
    pieces,
    { type: 'IS_OFFSIDE', playerId: subject.id },
    text,
  );
}

// オフサイド（パスつき）の場面の種類。設計は docs/quiz-scoring-design.md「4.3」。
// RECEIVER：オフサイドの位置の味方へ（なる）／OTHER：オフサイドの位置の味方はいるが、パスは別の味方へ（ならない）
// RUN：パスの瞬間はオフサイドでない位置から走りこむ（ならない）／LEVEL：同じラインで受ける（ならない）
export type OffsideCase = 'RECEIVER' | 'OTHER' | 'RUN' | 'LEVEL';
function offsidePass(
  setup: QuizSetup,
  rng: Rng,
  id: string,
  text: QuizText,
): Quiz | null {
  const { pitch } = setup;
  const L = pitch.lengthM,
    W = pitch.widthM;
  const gap = minGapM(pitch);
  let pieces = randomScene(setup, rng);
  const home = field(pieces, 'HOME').sort((a, b) => b.x - a.x);
  if (home.length < 3) return null;
  // うしろの方の味方がボールを持ち、前の方の味方にパスを出す。
  const holders = home.filter((p) => p.x < home[1].x - gap);
  if (!holders.length) return null;
  const owner = pick(rng, holders);
  pieces = withBall(pieces, owner, pitch);
  const lineOf = (ps: readonly BoardPiece[]) =>
    offsideLines(ps, pitch, true, false).find(
      (l) => l.attackingTeam === 'HOME',
    );
  const line = lineOf(pieces);
  if (!line) return null;
  // 見て分かる差にする（はっきり前・うしろ、または ちょうど同じライン）。
  const clear = Math.max(1.5, L * 0.025);
  const roll = rng();
  const kind: OffsideCase =
    roll < 0.4
      ? 'RECEIVER'
      : roll < 0.6
        ? 'OTHER'
        : roll < 0.8
          ? 'RUN'
          : 'LEVEL';
  const forwards = home.filter((p) => p.id !== owner.id).slice(0, 3);
  const receiver = pick(rng, forwards);
  const ahead = () => line.x + between(rng, clear, clear + 4);
  const behind = () => line.x - between(rng, clear, clear + 5);
  const place = (p: BoardPiece, x: number) => {
    if (x < 1 || x > L - 1) return false;
    pieces = moved(pieces, p.id, { x, y: p.y });
    return true;
  };
  let to: Point;
  if (kind === 'RECEIVER') {
    if (!place(receiver, ahead())) return null;
    to = { x: piece(pieces, receiver.id).x, y: receiver.y };
  } else if (kind === 'LEVEL') {
    if (!place(receiver, line.x)) return null;
    to = { x: line.x, y: receiver.y };
  } else if (kind === 'RUN') {
    if (!place(receiver, behind())) return null;
    // 受け手の前のスペースへ（スルーパス）。受け手は、パスのあとに走りこむ。
    to = {
      x: clamp(line.x + between(rng, 3, 8), 1, L - 1),
      y: clamp(receiver.y + between(rng, -4, 4), 1, W - 1),
    };
  } else {
    const subject = forwards.find((p) => p.id !== receiver.id);
    if (!subject) return null;
    if (!place(subject, ahead()) || !place(receiver, behind())) return null;
    to = { x: piece(pieces, receiver.id).x, y: receiver.y };
  }
  // 動かしたあとも、ラインが変わっていないこと。
  const after = lineOf(pieces);
  if (!after || Math.abs(after.x - line.x) > 1e-9) return null;
  if (!spaced(pieces, pitch)) return null;
  const offside = after.offsideIds.includes(receiver.id);
  if (offside !== (kind === 'RECEIVER')) return null;
  if (kind === 'OTHER' && after.offsideIds.length === 0) return null;
  // 長いパスは、ときどき浮き玉にする。
  const length = dist(owner, to);
  const loft = length >= minLoftM && length <= maxLoftM(pitch) && rng() < 0.3;
  return build(
    setup,
    id,
    pieces,
    {
      type: 'OFFSIDE_PASS',
      ownerId: owner.id,
      playerId: receiver.id,
      to,
      loft,
    },
    text,
  );
}
const piece = (ps: readonly BoardPiece[], id: string) =>
  ps.find((p) => p.id === id)!;

// スペース（採点つき）：相手の近くにいる味方が、どこに走りこむとパスを受けられるか。
// 設計は docs/quiz-scoring-design.md「4.5」。
function runSpace(
  setup: QuizSetup,
  rng: Rng,
  id: string,
  text: QuizText,
): Quiz | null {
  const { pitch } = setup;
  const gap = minGapM(pitch);
  const base = randomScene(setup, rng);
  if (!spaced(base, pitch)) return null;
  const home = field(base, 'HOME');
  const owners = home.filter((p) => p.x < pitch.lengthM * 0.7);
  if (!owners.length) return null;
  const owner = pick(rng, owners);
  const away = field(base, 'AWAY');
  // 走りこむ選手：出し手より前にいて、相手のすぐ近く（マークされている）味方。
  // いま オフサイドの位置にいる選手は、どこへ走っても パスを受けられないので選ばない。
  const offsideNow =
    offsideLines(withBall(base, owner, pitch), pitch, true, false).find(
      (l) => l.attackingTeam === 'HOME',
    )?.offsideIds ?? [];
  const runners = home.filter(
    (p) =>
      p.id !== owner.id &&
      !offsideNow.includes(p.id) &&
      p.x > owner.x &&
      Math.min(Infinity, ...away.map((a) => dist(a, p))) <= gap * 1.6,
  );
  // 合う選手が見つかるまで、同じ場面の ほかの選手も試す。
  for (let left = runners.length; left > 0; left--) {
    const runner = runners.splice(Math.floor(rng() * left), 1)[0];
    const quiz = build(
      setup,
      id,
      withBall(base, owner, pitch),
      { type: 'RUN_SPACE', ownerId: owner.id, playerId: runner.id },
      text,
    );
    const candidates = quizCandidates(quiz);
    if (topScore(candidates) < 0.4) continue;
    // その場で待つ（足もとのパス）が ◎ にならない場面だけ出す（走りこむほうが良い）。
    const stay = rateAnswer(quiz, runner, candidates);
    if (stay && stay.points >= 85) continue;
    const passes = candidates.filter((c) => !isDefendEval(c)) as PassEval[];
    if (alternatives(passes).filter((a) => a.points >= 60).length < 2) continue;
    if (scoredSolution(quiz, candidates)) return quiz;
  }
  return null;
}

function findSpace(
  setup: QuizSetup,
  rng: Rng,
  id: string,
  text: QuizText,
): Quiz | null {
  const pieces = randomScene(setup, rng);
  if (!spaced(pieces, setup.pitch)) return null;
  const owner = pick(rng, field(pieces, 'HOME'));
  const teamId: TeamId = rng() < 0.7 ? 'HOME' : 'AWAY';
  const quiz = build(
    setup,
    id,
    withBall(pieces, owner, setup.pitch),
    { type: 'FIND_SPACE', teamId, minDistanceM: spaceDistanceM(setup.pitch) },
    text,
  );
  return findSolution(quiz) ? quiz : null;
}

export function canGenerate(type: QuizRule['type'], pitch: PitchFormat) {
  return (
    (type !== 'IS_OFFSIDE' && type !== 'OFFSIDE_PASS') ||
    offsideAvailable(pitch)
  );
}

// seed から問題を1つ作る。作れなかった場合は seed を変えて何度か試す。
export function generateQuiz(
  type: QuizRule['type'],
  setup: QuizSetup,
  seed: number,
  text: QuizText,
): Quiz | null {
  if (!canGenerate(type, setup.pitch) || !setup.formations.length) return null;
  const make = {
    PASS_GIVE: passGive,
    PASS_RECEIVE: passReceive,
    BLOCK_LANE: blockLane,
    DEFEND: defend,
    IS_OFFSIDE: isOffside,
    OFFSIDE_PASS: offsidePass,
    FIND_SPACE: findSpace,
    RUN_SPACE: runSpace,
  }[type];
  const rng = seededRng(seed);
  // パスを だす の 3回に1回は「フワッと なら通る」場面。seed ごとに決め、作り直しても変えない。
  const wantLoft = seededRng(seed ^ 0x5bd1e995)() < 0.35;
  for (let attempt = 0; attempt < 60; attempt++) {
    const quiz =
      type === 'PASS_GIVE'
        ? passGive(
            setup,
            rng,
            'gen-' + setup.pitch.id + '-' + type + '-' + seed,
            text,
            wantLoft,
          )
        : make(
            setup,
            rng,
            'gen-' + setup.pitch.id + '-' + type + '-' + seed,
            text,
          );
    if (quiz && validQuiz(quiz) && ballClear(quiz.scene.pieces, setup.pitch))
      return quiz;
  }
  return null;
}
