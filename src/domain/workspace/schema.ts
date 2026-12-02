import { validQuiz } from '../quiz/quiz';
import { formats } from '../../data/board';
import { passDefaults } from '../board/pass-lanes';
import { playbackDefaults } from '../board/steps';
import { defaultAppearance } from '../board/model';
import { readSavedFormation } from '../board/formations';
import type { BoardDocument, BoardBackup } from './document';
type Check = (value: unknown) => boolean;
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const num =
  (min: number, max: number): Check =>
  (v) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const str =
  (max: number): Check =>
  (v) =>
    typeof v === 'string' && v.length <= max;
const one =
  (...values: unknown[]): Check =>
  (v) =>
    values.includes(v);
const bool: Check = (v) => typeof v === 'boolean';
const optional =
  (check: Check): Check =>
  (v) =>
    v === undefined || check(v);
const array =
  (check: Check, max: number): Check =>
  (v) =>
    Array.isArray(v) && v.length <= max && v.every(check);
const shape =
  (fields: Record<string, Check>): Check =>
  (v) =>
    record(v) &&
    Object.keys(v).every((k) => Object.hasOwn(fields, k)) &&
    Object.entries(fields).every(([k, c]) => c(v[k]));
const point = shape({ x: num(-100000, 100000), y: num(-100000, 100000) });
const color: Check = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const role = one('GK', 'DF', 'MF', 'FW');
const position = one(
  'GK',
  'CB',
  'LB',
  'RB',
  'DM',
  'CM',
  'AM',
  'LM',
  'RM',
  'LW',
  'RW',
  'ST',
);
const piece = shape({
  id: str(100),
  kind: one('PLAYER', 'BALL'),
  teamId: optional(one('HOME', 'AWAY')),
  role: optional(role),
  position: optional(position),
  label: str(80),
  x: num(-10000, 10000),
  y: num(-10000, 10000),
  coverRadiusM: optional(num(0.01, 10000)),
  isMe: optional(bool),
  meName: optional(str(30)),
  bubble: optional(shape({ text: str(80) })),
});
const base = { id: str(100), color, widthM: num(0.001, 100) };
const annotation: Check = (v) => {
  if (!record(v)) return false;
  const variants: Record<string, Check> = {
    freehand: shape({
      ...base,
      type: one('freehand'),
      points: array(
        shape({
          x: num(-100000, 100000),
          y: num(-100000, 100000),
          pressure: num(0, 1),
        }),
        200000,
      ),
      pressure: bool,
    }),
    arrow: shape({
      ...base,
      type: one('arrow'),
      start: point,
      end: point,
      control: optional(point),
      style: one('run', 'pass', 'dribble'),
      attachedPieceId: optional(str(100)),
    }),
    ellipse: shape({
      ...base,
      type: one('ellipse'),
      start: point,
      end: point,
      filled: bool,
    }),
    rect: shape({
      ...base,
      type: one('rect'),
      start: point,
      end: point,
      filled: bool,
    }),
    polygon: shape({
      ...base,
      type: one('polygon'),
      points: array(point, 5000),
    }),
    text: shape({
      ...base,
      type: one('text'),
      pos: point,
      text: str(80),
      size: one('S', 'M', 'L'),
    }),
  };
  return (
    typeof v.type === 'string' &&
    Object.hasOwn(variants, v.type) &&
    variants[v.type](v)
  );
};
const markings = shape({
  kind: one('FOOTBALL'),
  ...Object.fromEntries(
    [
      'centerRadiusM',
      'cornerRadiusM',
      'penaltyDepthM',
      'penaltySideM',
      'penaltyMarkM',
      'penaltyArcM',
      'goalAreaDepthM',
      'goalAreaSideM',
      'secondPenaltyMarkM',
      'penaltyJoinWidthM',
      'substitutionStartM',
      'substitutionLengthM',
    ].map((k) => [k, num(0, 10000)]),
  ),
  pointRadiusM: optional(num(0, 100)),
  cornerDistanceM: optional(num(0, 100)),
});
const pitch = shape({
  id: one('F5S', 'F8', 'F11'),
  players: one(5, 8, 11),
  lengthM: num(1, 1000),
  widthM: num(1, 1000),
  goalWidthM: num(0.01, 1000),
  goalHeightM: num(0.01, 1000),
  goalDepthM: num(0.01, 100),
  offsideEnabled: bool,
  freeKickDistanceM: optional(num(0.1, 100)),
  lineBase: optional(one('EIGHT', 'SCALED_EIGHT', 'ELEVEN')),
  markings,
  source: str(6000),
});
const appearance = shape({
  size: one('S', 'M', 'L'),
  homeColor: color,
  awayColor: color,
  homeGkColor: color,
  awayGkColor: color,
  players: optional(one('TOKEN', 'PIXEL')),
});
const drawing = shape({
  tool: one(
    'MOVE',
    'FREEHAND',
    'ARROW',
    'CURVE',
    'ELLIPSE',
    'RECT',
    'POLYGON',
    'TEXT',
    'ERASER',
  ),
  color,
  widthM: num(0.001, 100),
  filled: bool,
  pressure: bool,
  fingerDraw: bool,
  arrowStyle: one('run', 'pass', 'dribble'),
  textSize: one('S', 'M', 'L'),
  visible: bool,
  legend: bool,
  side: one('left', 'right'),
});
const overlays = shape({
  passLanes: bool,
  setPieceDistance: bool,
  laneWidthM: num(0.1, 10),
  laneGrowth: num(0, 1),
  maxPassM: num(1, 1000),
  ownerId: (v) => v === null || str(100)(v),
  offsideLine: bool,
  highlightOffside: bool,
  offsideTarget: one('HOME', 'AWAY', 'BOTH'),
  coverCircles: bool,
  coverRadiusM: num(0.01, 10000),
  territory: bool,
  includeGk: bool,
  zones: one('NONE', 'THIRDS', 'FIVE_LANES'),
  labels: bool,
  labelMode: one('NUMBER', 'POSITION'),
  awayTeam: bool,
});
const step = shape({
  id: str(100),
  pieces: array(piece, 100),
  annotations: array(annotation, 5000),
  formationIds: shape({ HOME: str(100), AWAY: str(100) }),
});
const quizRule: Check = (v) => {
  if (!record(v)) return false;
  if (v.type === 'PASS_GIVE')
    return shape({ type: one('PASS_GIVE'), ownerId: str(100) })(v);
  if (v.type === 'PASS_RECEIVE')
    return shape({
      type: one('PASS_RECEIVE'),
      ownerId: str(100),
      playerId: str(100),
    })(v);
  if (v.type === 'RUN_SPACE')
    return shape({
      type: one('RUN_SPACE'),
      ownerId: str(100),
      playerId: str(100),
    })(v);
  if (v.type === 'DEFEND')
    return shape({
      type: one('DEFEND'),
      ownerId: str(100),
      playerId: str(100),
    })(v);
  if (v.type === 'BLOCK_LANE')
    return shape({
      type: one('BLOCK_LANE'),
      ownerId: str(100),
      targetId: str(100),
      playerId: str(100),
    })(v);
  if (v.type === 'OFFSIDE_PASS')
    return (
      shape({
        type: one('OFFSIDE_PASS'),
        ownerId: str(100),
        playerId: str(100),
        to: record,
        loft: bool,
      })(v) &&
      record(v.to) &&
      typeof v.to.x === 'number' &&
      typeof v.to.y === 'number'
    );
  if (v.type === 'IS_OFFSIDE')
    return shape({ type: one('IS_OFFSIDE'), playerId: str(100) })(v);
  return shape({
    type: one('FIND_SPACE'),
    teamId: one('HOME', 'AWAY'),
    minDistanceM: num(0.1, 1000),
  })(v);
};
const quiz = shape({
  id: str(100),
  question: str(200),
  hint: str(200),
  rule: quizRule,
  scene: shape({
    pitch,
    pieces: array(piece, 100),
    homeAttacksRight: bool,
    appearance,
    pass: shape({
      laneWidthM: num(0.1, 10),
      laneGrowth: num(0, 1),
      maxPassM: num(1, 1000),
      ownerId: (v) => v === null || str(100)(v),
    }),
  }),
});
const content = shape({
  quizzes: array(quiz, 300),
  steps: array(step, 300),
  activeStepId: str(100),
  sharedAnnotations: array(annotation, 5000),
  playback: shape({
    speed: one('SLOW', 'NORMAL', 'FAST'),
    loop: bool,
    onionSkin: bool,
  }),
  pitch,
  formatId: one('F5S', 'F8', 'F11'),
  appearance,
  viewMode: one('FULL', 'HALF_ATTACK', 'HALF_DEFENSE'),
  homeAttacksRight: bool,
  camera: shape({ zoom: num(1, 4), center: point }),
  counts: shape({ HOME: one(5, 8, 11), AWAY: one(5, 8, 11) }),
  formationIds: shape({ HOME: str(100), AWAY: str(100) }),
  savedFormations: array((v) => readSavedFormation(v) !== null, 1000),
  pieces: array(piece, 100),
  annotations: array(annotation, 5000),
  drawing,
  overlays,
});
const document = shape({
  schemaVersion: one(1),
  kind: one('mieru-soccer-board'),
  id: str(100),
  name: str(60),
  createdAt: num(0, 1e15),
  updatedAt: num(0, 1e15),
  content,
});
export const maxFileBytes = 16 * 1024 * 1024;
export function readBoard(value: unknown): BoardDocument | null {
  if (!record(value) || !record(value.content)) return null;
  if (!record(value.content.overlays) || !record(value.content.pitch))
    return null;
  const legacyPitch = value.content.pitch;
  const format = Object.values(formats).find((f) => f.id === legacyPitch.id);
  // 旧版にない表示設定は初期値を補い、選手の任意情報はそのまま検査する。
  const migrated = {
    ...value,
    content: {
      ...value.content,
      quizzes: value.content.quizzes ?? [],
      pitch: {
        ...legacyPitch,
        ...(legacyPitch.freeKickDistanceM === undefined &&
        format?.freeKickDistanceM !== undefined
          ? { freeKickDistanceM: format.freeKickDistanceM }
          : {}),
      },
      overlays: {
        ...passDefaults,
        passLanes: false,
        setPieceDistance: false,
        ...value.content.overlays,
      },
      steps: value.content.steps ?? [
        {
          id: 'step-1',
          pieces: value.content.pieces,
          annotations: value.content.annotations,
          formationIds: value.content.formationIds,
        },
      ],
      activeStepId: value.content.activeStepId ?? 'step-1',
      sharedAnnotations: value.content.sharedAnnotations ?? [],
      playback: value.content.playback ?? { ...playbackDefaults },
      appearance: value.content.appearance ?? { ...defaultAppearance },
    },
  };
  if (!document(migrated)) return null;
  const board = migrated as unknown as BoardDocument;
  const c = board.content;
  if (
    new Set(c.quizzes.map((q) => q.id)).size !== c.quizzes.length ||
    c.quizzes.some((q) => !validQuiz(q))
  )
    return null;
  if (!board.id || !board.name.trim() || c.pitch.id !== c.formatId) return null;
  if (
    new Set(c.pieces.map((p) => p.id)).size !== c.pieces.length ||
    new Set(c.annotations.map((a) => a.id)).size !== c.annotations.length
  )
    return null;
  if (c.pieces.filter((p) => p.kind === 'BALL').length !== 1) return null;
  if (
    c.pieces.length !== c.counts.HOME + c.counts.AWAY + 1 ||
    c.pieces.some((p) => !p.id)
  )
    return null;
  if (
    c.pitch.players !==
    ({ F5S: 5, F8: 8, F11: 11 } as const)[c.formatId as 'F5S' | 'F8' | 'F11']
  )
    return null;
  if (
    c.pitch.goalWidthM >= c.pitch.widthM ||
    c.pitch.markings.centerRadiusM * 2 >
      Math.min(c.pitch.lengthM, c.pitch.widthM)
  )
    return null;
  for (const team of ['HOME', 'AWAY'] as const) {
    const players = c.pieces.filter(
      (p) => p.kind === 'PLAYER' && p.teamId === team,
    );
    if (
      players.length !== c.counts[team] ||
      players.filter((p) => p.role === 'GK').length !== 1
    )
      return null;
  }
  if (
    !c.steps.length ||
    new Set(c.steps.map((step) => step.id)).size !== c.steps.length ||
    !c.steps.some((step) => step.id === c.activeStepId)
  )
    return null;
  const sharedIds = new Set(c.sharedAnnotations.map((a) => a.id));
  if (sharedIds.size !== c.sharedAnnotations.length) return null;
  for (const step of c.steps) {
    if (
      !step.id ||
      new Set(step.pieces.map((p) => p.id)).size !== step.pieces.length ||
      new Set(step.annotations.map((a) => a.id)).size !==
        step.annotations.length ||
      step.annotations.some((a) => sharedIds.has(a.id))
    )
      return null;
    if (step.pieces.filter((p) => p.kind === 'BALL').length !== 1) return null;
    for (const team of ['HOME', 'AWAY'] as const) {
      const players = step.pieces.filter(
        (p) => p.kind === 'PLAYER' && p.teamId === team,
      );
      if (
        players.length !== c.counts[team] ||
        players.filter((p) => p.role === 'GK').length !== 1
      )
        return null;
    }
    if (
      step.pieces.some((p) => !p.id || (p.kind === 'PLAYER' && !p.teamId)) ||
      step.annotations.some((a) => !a.id)
    )
      return null;
    for (const a of [...step.annotations, ...c.sharedAnnotations])
      if (
        a.type === 'arrow' &&
        a.attachedPieceId &&
        !step.pieces.some((p) => p.id === a.attachedPieceId)
      )
        return null;
  }
  return structuredClone(board);
}
export function parseBoards(text: string): BoardDocument[] | null {
  if (text.length > maxFileBytes) return null;
  try {
    const value: unknown = JSON.parse(text);
    const single = readBoard(value);
    if (single) return [single];
    if (
      !record(value) ||
      value.schemaVersion !== 1 ||
      value.kind !== 'mieru-soccer-backup' ||
      !Array.isArray(value.boards) ||
      value.boards.length > 1000
    )
      return null;
    const boards = value.boards.map(readBoard);
    return boards.every((b): b is BoardDocument => b !== null) ? boards : null;
  } catch {
    return null;
  }
}
export function backupOf(boards: BoardDocument[]): BoardBackup {
  return { schemaVersion: 1, kind: 'mieru-soccer-backup', boards };
}
