import { formationPositions } from './positions';
import type {
  BoardPiece,
  FormationPoint,
  PitchFormat,
  TeamId,
  FormatId,
} from './model';
export interface Formation {
  id: string;
  name: string;
  rows: readonly number[];
  points: readonly FormationPoint[];
  formatIds: readonly FormatId[];
}
export interface SavedFormation extends Formation {
  formatId: FormatId;
}
const roles = ['GK', 'DF', 'MF', 'FW'] as const;
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
export function readFormation(value: unknown): Formation | null {
  if (
    !record(value) ||
    typeof value.id !== 'string' ||
    !value.id ||
    typeof value.name !== 'string' ||
    !Array.isArray(value.rows) ||
    !value.rows.every((n: unknown) => Number.isInteger(n) && Number(n) > 0) ||
    !Array.isArray(value.points) ||
    value.points.length < 1 ||
    value.points.length > 11 ||
    !Array.isArray(value.formatIds) ||
    !value.formatIds.every(isFormatId)
  )
    return null;
  const points: FormationPoint[] = [];
  for (const point of value.points) {
    if (
      !record(point) ||
      typeof point.x !== 'number' ||
      typeof point.y !== 'number' ||
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y) ||
      point.x < 0 ||
      point.x > 1 ||
      point.y < 0 ||
      point.y > 1
    )
      return null;
    const role = roles.find((role) => role === point.role);
    if (!role) return null;
    points.push({ x: point.x, y: point.y, role });
  }
  if (
    points[0].role !== 'GK' ||
    points.filter((p) => p.role === 'GK').length !== 1
  )
    return null;
  return {
    id: value.id,
    name: value.name,
    rows: value.rows.map(Number),
    points,
    formatIds: value.formatIds.filter(isFormatId),
  };
}
export function isFormatId(value: unknown): value is FormatId {
  return (
    typeof value === 'string' &&
    ['F8', 'F7', 'F6', 'F5S', 'F5', 'F11', 'F4', 'CUSTOM'].includes(value)
  );
}
export function readSavedFormation(value: unknown): SavedFormation | null {
  const formation = readFormation(value);
  if (
    !formation ||
    !record(value) ||
    !isFormatId(value.formatId) ||
    !formation.name.trim() ||
    formation.name.length > 60 ||
    !formation.id.startsWith('user-') ||
    formation.id.length > 100 ||
    !formation.formatIds.includes(value.formatId)
  )
    return null;
  return { ...formation, formatId: value.formatId };
}
export function fitFormation(
  formation: Formation,
  count: number,
): FormationPoint[] {
  if (!Number.isInteger(count) || count < 1 || count > 11)
    throw new RangeError('人数は1〜11人です');
  const points = formation.points
    .slice(0, count)
    .map((point) => ({ ...point }));
  while (points.length < count) {
    const candidates = [0.4, 0.32, 0.24].flatMap((x) =>
      [0.2, 0.4, 0.6, 0.8].map((y) => ({ x, y, role: 'FW' as const })),
    );
    const next = candidates.reduce((best, candidate) => {
      const distance = Math.min(
        ...points.map((point) =>
          Math.hypot(point.x - candidate.x, point.y - candidate.y),
        ),
      );
      const previous = Math.min(
        ...points.map((point) =>
          Math.hypot(point.x - best.x, point.y - best.y),
        ),
      );
      return distance > previous ? candidate : best;
    }, candidates[0]);
    points.push(next);
  }
  return points;
}
export function nearestFormations(
  formations: readonly Formation[],
  count: number,
  formatId: FormatId,
): Formation[] {
  const minimum = Math.min(
    ...formations.map((formation) => Math.abs(formation.points.length - count)),
  );
  return formations
    .filter(
      (formation) => Math.abs(formation.points.length - count) === minimum,
    )
    .sort(
      (a, b) =>
        Number(b.formatIds.includes(formatId)) -
        Number(a.formatIds.includes(formatId)),
    );
}
export function arrangeTeam(
  pieces: readonly BoardPiece[],
  teamId: TeamId,
  formation: Formation,
  count: number,
  pitch: PitchFormat,
  homeAttacksRight: boolean,
): readonly BoardPiece[] {
  const existing = pieces.filter((piece) => piece.teamId === teamId);
  const attacksRight = teamId === 'HOME' ? homeAttacksRight : !homeAttacksRight;
  const fitted = fitFormation(formation, count);
  const positions = formationPositions(fitted, attacksRight);
  const players = fitted.map((point, index): BoardPiece => ({
    ...(existing[index] ?? {
      id: teamId.toLowerCase() + '-' + (index + 1),
      kind: 'PLAYER',
      teamId,
      label: String(index + 1),
    }),
    role: point.role,
    position: positions[index],
    x: (attacksRight ? point.x : 1 - point.x) * pitch.lengthM,
    y: point.y * pitch.widthM,
  }));
  return [
    ...pieces.filter(
      (piece) => piece.teamId !== teamId && piece.kind !== 'BALL',
    ),
    ...players,
    ...pieces.filter((piece) => piece.kind === 'BALL'),
  ];
}
export function captureFormation(
  id: string,
  name: string,
  pieces: readonly BoardPiece[],
  teamId: TeamId,
  pitch: PitchFormat,
  homeAttacksRight: boolean,
): SavedFormation | null {
  const attacksRight = teamId === 'HOME' ? homeAttacksRight : !homeAttacksRight;
  const points = pieces
    .filter((piece) => piece.teamId === teamId)
    .map((piece) => ({
      x: attacksRight ? piece.x / pitch.lengthM : 1 - piece.x / pitch.lengthM,
      y: piece.y / pitch.widthM,
      role: piece.role ?? 'FW',
    }));
  return readSavedFormation({
    id,
    name: name.trim(),
    rows: [],
    formatIds: [pitch.id],
    formatId: pitch.id,
    points,
  });
}
export function rescalePieces(
  pieces: readonly BoardPiece[],
  before: PitchFormat,
  after: PitchFormat,
): readonly BoardPiece[] {
  return pieces.map((piece) => ({
    ...piece,
    x: (piece.x * after.lengthM) / before.lengthM,
    y: (piece.y * after.widthM) / before.widthM,
  }));
}
