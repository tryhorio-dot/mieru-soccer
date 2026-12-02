import type {
  BoardPiece,
  BoardSnapshot,
  PitchFormat,
  PieceAppearance,
  Point,
  TeamId,
} from '../board/model';
import type { PassSettings } from '../board/pass-lanes';
import { passLanes } from '../board/pass-lanes';
import {
  offsideAvailable,
  offsideLines,
  onPitch,
  overlayPlayers,
} from '../board/overlays';
import { voronoiCells } from '../board/voronoi';
import { initialCamera } from '../board/navigation';
export type QuizRule =
  | { type: 'PASS_GIVE'; ownerId: string }
  | { type: 'PASS_RECEIVE'; ownerId: string; playerId: string }
  | { type: 'BLOCK_LANE'; ownerId: string; targetId: string; playerId: string }
  // まもる（採点つき）：ボールを持つ相手に対して、守る選手を いちばん いい 位置へ動かす。
  | { type: 'DEFEND'; ownerId: string; playerId: string }
  | { type: 'IS_OFFSIDE'; playerId: string }
  // オフサイド（パスつき）：ownerId が to へパスを出し、playerId が受ける。この パスで オフサイドに なるか。
  | {
      type: 'OFFSIDE_PASS';
      ownerId: string;
      playerId: string;
      to: Point;
      loft: boolean;
    }
  | { type: 'FIND_SPACE'; teamId: TeamId; minDistanceM: number }
  // スペース（採点つき）：playerId が どこに走りこむと、ownerId からパスを受けられるか。
  | { type: 'RUN_SPACE'; ownerId: string; playerId: string };
export interface Quiz {
  id: string;
  question: string;
  hint: string;
  scene: {
    pitch: PitchFormat;
    pieces: readonly BoardPiece[];
    homeAttacksRight: boolean;
    appearance: PieceAppearance;
    pass: PassSettings;
  };
  rule: QuizRule;
}
// loft：パスを だす では フワッと を選んだ、パスを うける・まもる では フワッと あり。
export type QuizResponse = { offside?: boolean; point?: Point; loft?: boolean };
export function quizScene(s: BoardSnapshot): Quiz['scene'] {
  const { laneWidthM, laneGrowth, maxPassM, ownerId } = s.overlays;
  return structuredClone({
    pitch: s.pitch,
    pieces: s.pieces,
    homeAttacksRight: s.homeAttacksRight,
    appearance: s.appearance,
    pass: { laneWidthM, laneGrowth, maxPassM, ownerId },
  });
}
export function movableIds(quiz: Quiz): readonly string[] {
  return quiz.rule.type === 'PASS_RECEIVE' ||
    quiz.rule.type === 'BLOCK_LANE' ||
    quiz.rule.type === 'DEFEND'
    ? [quiz.rule.playerId]
    : [];
}
// 保存時点の場面を保持するため、元のステップを編集・削除しても出題内容は変わらない。
export function validQuiz(quiz: Quiz): boolean {
  const { scene, rule } = quiz;
  const players = overlayPlayers(scene.pieces, scene.pitch, false);
  const find = (id: string) => players.find((p) => p.id === id);
  if (
    !quiz.id ||
    !quiz.question.trim() ||
    !quiz.hint.trim() ||
    new Set(scene.pieces.map((p) => p.id)).size !== scene.pieces.length ||
    scene.pieces.filter((p) => p.kind === 'BALL').length !== 1
  )
    return false;
  if (rule.type === 'PASS_GIVE') {
    const owner = find(rule.ownerId);
    return (
      !!owner &&
      players.some((p) => p.teamId === owner.teamId && p.id !== owner.id)
    );
  }
  if (rule.type === 'FIND_SPACE')
    return (
      players.some((p) => p.teamId === rule.teamId) &&
      players.some((p) => p.teamId !== rule.teamId) &&
      Number.isFinite(rule.minDistanceM) &&
      rule.minDistanceM >= 0.1 &&
      rule.minDistanceM <= 1000
    );
  const player = find(rule.playerId);
  if (!player) return false;
  if (rule.type === 'IS_OFFSIDE') return offsideAvailable(scene.pitch);
  if (rule.type === 'OFFSIDE_PASS') {
    const owner = find(rule.ownerId);
    return (
      offsideAvailable(scene.pitch) &&
      !!owner &&
      owner.id !== player.id &&
      owner.teamId === player.teamId &&
      Number.isFinite(rule.to.x) &&
      Number.isFinite(rule.to.y) &&
      onPitch(rule.to, scene.pitch)
    );
  }
  const owner = find(rule.ownerId);
  if (!owner || owner.id === player.id) return false;
  if (rule.type === 'PASS_RECEIVE') return owner.teamId === player.teamId;
  if (rule.type === 'DEFEND') return owner.teamId !== player.teamId;
  if (rule.type === 'RUN_SPACE') return owner.teamId === player.teamId;
  const target = find(rule.targetId);
  return (
    !!target &&
    target.id !== owner.id &&
    owner.teamId === target.teamId &&
    owner.teamId !== player.teamId
  );
}
export function judgeQuiz(
  quiz: Quiz,
  pieces: readonly BoardPiece[],
  response: QuizResponse = {},
): boolean {
  if (!validQuiz(quiz)) return false;
  const { rule, scene } = quiz;
  // パスを だす・まもる（DEFEND）は点数で採点する（score.ts の isCorrect を使う）。
  if (
    rule.type === 'PASS_GIVE' ||
    rule.type === 'DEFEND' ||
    rule.type === 'RUN_SPACE'
  )
    return false;
  // 解答側から固定コマを書き換えても、判定には採用しない。
  const allowed = movableIds(quiz);
  const actual = scene.pieces.map((p) => {
    const next = allowed.includes(p.id)
      ? pieces.find(
          (next) =>
            next.id === p.id &&
            Number.isFinite(next.x) &&
            Number.isFinite(next.y),
        )
      : undefined;
    return next ? { ...p, x: next.x, y: next.y } : p;
  });
  if (rule.type === 'PASS_RECEIVE' || rule.type === 'BLOCK_LANE') {
    const lanes = passLanes(actual, scene.pitch, {
      ...scene.pass,
      ownerId: rule.ownerId,
    });
    const target = rule.type === 'PASS_RECEIVE' ? rule.playerId : rule.targetId;
    return lanes.some(
      (lane) =>
        lane.to.id === target &&
        lane.status === (rule.type === 'PASS_RECEIVE' ? 'OPEN' : 'BLOCKED'),
    );
  }
  if (rule.type === 'OFFSIDE_PASS') {
    // パスの瞬間（場面のまま）に、受ける選手がオフサイドの位置にいれば反則。
    const offside = offsideLines(
      scene.pieces,
      scene.pitch,
      scene.homeAttacksRight,
      false,
    ).some((line) => line.offsideIds.includes(rule.playerId));
    return response.offside !== undefined && response.offside === offside;
  }
  if (rule.type === 'IS_OFFSIDE') {
    const offside = offsideLines(
      actual,
      scene.pitch,
      scene.homeAttacksRight,
      false,
    ).some((line) => line.offsideIds.includes(rule.playerId));
    return response.offside !== undefined && response.offside === offside;
  }
  const point = response.point;
  if (!point || !onPitch(point, scene.pitch)) return false;
  const players = overlayPlayers(actual, scene.pitch, false);
  const cells = voronoiCells(
    players,
    scene.pitch.lengthM,
    scene.pitch.widthM,
    true,
  );
  // ボロノイの最近傍点を利用し、両チーム同距離の境界は正解に含めない。
  const distances = cells.map((cell) => ({
    cell,
    distance: Math.hypot(cell.site.x - point.x, cell.site.y - point.y),
  }));
  const own = Math.min(
    ...distances
      .filter(
        (d) => d.cell.teams.length === 1 && d.cell.teams[0] === rule.teamId,
      )
      .map((d) => d.distance),
  );
  const other = Math.min(
    ...distances
      .filter((d) => d.cell.teams.some((t) => t !== rule.teamId))
      .map((d) => d.distance),
  );
  return own < other - 1e-9 && other >= rule.minDistanceM;
}
export function quizBoard(
  base: BoardSnapshot,
  quiz: Quiz,
  pieces: readonly BoardPiece[],
  reveal: boolean,
): BoardSnapshot {
  const { scene, rule } = quiz;
  // パスの線は まもる 問題だけ（パスを だす・うける は点数で採点し、答えを見せないため）。
  const movement = rule.type === 'BLOCK_LANE';
  const offsideKind =
    rule.type === 'IS_OFFSIDE' || rule.type === 'OFFSIDE_PASS';
  return {
    ...base,
    pitch: scene.pitch,
    formatId: scene.pitch.id,
    // もんだい・ティキタカは、子どもが見る画面なので ドット絵の選手で描く。
    appearance: { ...scene.appearance, players: 'PIXEL' },
    pieces,
    homeAttacksRight: scene.homeAttacksRight,
    viewMode: 'FULL',
    camera: initialCamera(scene.pitch, 'FULL', scene.homeAttacksRight),
    annotations: [],
    playback: { ...base.playback, onionSkin: false },
    overlays: {
      ...base.overlays,
      ...scene.pass,
      ownerId: movement ? rule.ownerId : null,
      passLanes: movement,
      territory: rule.type === 'FIND_SPACE' && reveal,
      includeGk: true,
      offsideLine: offsideKind && reveal,
      highlightOffside: offsideKind && reveal,
      offsideTarget: offsideKind
        ? scene.pieces.find((p) => p.id === rule.playerId)?.teamId === 'HOME'
          ? 'AWAY'
          : 'HOME'
        : 'BOTH',
      setPieceDistance: false,
      coverCircles: false,
      zones: 'NONE',
      awayTeam: true,
      labels: true,
    },
  };
}
// もんだいモードで種類ごとに選べるよう、出す順番を決めておく。
export const quizTypes = [
  'PASS_GIVE',
  'PASS_RECEIVE',
  'OFFSIDE_PASS',
  'DEFEND',
  'RUN_SPACE',
] as const satisfies readonly QuizRule['type'][];
// 解く子どもの立場：どちらのチームとして考えるか、どちらが攻めているか。
// - パス：動かす選手のチームで、攻める
// - まもる：動かす選手のチームで、守る（攻めているのはパスを出すチーム）
// - オフサイド：見て判断する（攻めているのは答える選手のチーム）
// - スペース：探すチーム
export interface QuizTeams {
  you: TeamId | null;
  role: 'ATTACK' | 'DEFEND' | 'JUDGE' | 'SPACE';
  attacking: TeamId;
}
export function quizTeams(quiz: Quiz): QuizTeams | null {
  const { rule, scene } = quiz;
  const team = (id: string) => scene.pieces.find((p) => p.id === id)?.teamId;
  if (rule.type === 'FIND_SPACE')
    return { you: rule.teamId, role: 'SPACE', attacking: rule.teamId };
  if (rule.type === 'PASS_GIVE') {
    const owner = team(rule.ownerId);
    return owner ? { you: owner, role: 'ATTACK', attacking: owner } : null;
  }
  const subject = team(rule.playerId);
  if (!subject) return null;
  if (rule.type === 'IS_OFFSIDE' || rule.type === 'OFFSIDE_PASS')
    return { you: null, role: 'JUDGE', attacking: subject };
  if (rule.type === 'PASS_RECEIVE' || rule.type === 'RUN_SPACE')
    return { you: subject, role: 'ATTACK', attacking: subject };
  // まもる（BLOCK_LANE・DEFEND）：攻めているのはボールを持つチーム。
  const owner = team(rule.ownerId);
  return owner ? { you: subject, role: 'DEFEND', attacking: owner } : null;
}
// そのチームが攻める向き（グラウンドの長さの向き）。右なら 1、左なら -1。
export function attackSign(team: TeamId, homeAttacksRight: boolean): 1 | -1 {
  return (team === 'HOME') === homeAttacksRight ? 1 : -1;
}
// オフサイド（パスつき）の解説に使う事実：パスの瞬間の位置と、ボールがだれに行ったか。
export interface OffsidePassFacts {
  offside: boolean; // 受ける選手がオフサイドの位置にいた（反則）
  level: boolean; // 受ける選手が、後ろから2人目の相手と同じライン
  runs: boolean; // 受ける選手が、パスのあと前へ走って受ける
  others: string[]; // オフサイドの位置にいたが、ボールが来なかった味方
  lineX: number | null; // パスの瞬間のオフサイドライン
}
export function offsidePassFacts(quiz: Quiz): OffsidePassFacts | null {
  const { rule, scene } = quiz;
  if (rule.type !== 'OFFSIDE_PASS') return null;
  const receiver = scene.pieces.find((p) => p.id === rule.playerId);
  if (!receiver?.teamId) return null;
  const line = offsideLines(
    scene.pieces,
    scene.pitch,
    scene.homeAttacksRight,
    false,
  ).find((l) => l.attackingTeam === receiver.teamId);
  const sign = attackSign(receiver.teamId, scene.homeAttacksRight);
  return {
    offside: !!line?.offsideIds.includes(receiver.id),
    level: !!line && Math.abs(receiver.x - line.x) < 1e-6,
    runs: sign * (rule.to.x - receiver.x) > 1,
    others: (line?.offsideIds ?? []).filter((id) => id !== receiver.id),
    lineX: line?.x ?? null,
  };
}
