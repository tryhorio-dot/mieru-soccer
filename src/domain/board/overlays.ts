import { passDefaults } from './pass-lanes';
import type { PassSettings } from './pass-lanes';
import type { PlayerLabelMode } from './positions';
import type { BoardPiece, PitchFormat, Point, TeamId } from './model';
export interface OverlayOptions extends PassSettings {
  passLanes: boolean;
  setPieceDistance: boolean;
  offsideLine: boolean;
  offsideTarget: 'HOME' | 'AWAY' | 'BOTH';
  highlightOffside: boolean;
  coverCircles: boolean;
  coverRadiusM: number;
  territory: boolean;
  includeGk: boolean;
  zones: 'NONE' | 'THIRDS' | 'FIVE_LANES';
  labels: boolean;
  labelMode: PlayerLabelMode;
  awayTeam: boolean;
}
export type OffsideDisplay = 'OFF' | 'LINE' | 'MARKERS';
export function offsideDisplay(
  options: Pick<OverlayOptions, 'offsideLine' | 'highlightOffside'>,
): OffsideDisplay {
  return !options.offsideLine
    ? 'OFF'
    : options.highlightOffside
      ? 'MARKERS'
      : 'LINE';
}
export function nextOffsideDisplay(
  options: Pick<OverlayOptions, 'offsideLine' | 'highlightOffside'>,
): Pick<OverlayOptions, 'offsideLine' | 'highlightOffside'> {
  const mode = offsideDisplay(options);
  return { offsideLine: mode !== 'MARKERS', highlightOffside: mode === 'LINE' };
}
export function defaultOverlays(coverRadiusM: number): OverlayOptions {
  return {
    ...passDefaults,
    passLanes: false,
    setPieceDistance: false,
    offsideLine: false,
    offsideTarget: 'BOTH',
    highlightOffside: false,
    coverCircles: false,
    coverRadiusM,
    territory: false,
    includeGk: true,
    zones: 'NONE',
    labels: true,
    labelMode: 'NUMBER',
    awayTeam: true,
  };
}
export function onPitch(
  p: Point,
  pitch: Pick<PitchFormat, 'lengthM' | 'widthM'>,
): boolean {
  return (
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    p.x >= 0 &&
    p.x <= pitch.lengthM &&
    p.y >= 0 &&
    p.y <= pitch.widthM
  );
}
export function overlayPlayers(
  pieces: readonly BoardPiece[],
  pitch: PitchFormat,
  includeOutside: boolean,
): BoardPiece[] {
  return pieces.filter(
    (p) =>
      p.kind === 'PLAYER' &&
      p.teamId &&
      Number.isFinite(p.x) &&
      Number.isFinite(p.y) &&
      (includeOutside || onPitch(p, pitch)),
  );
}
export function offsideAvailable(pitch: PitchFormat): boolean {
  return pitch.id !== 'F5' && pitch.offsideEnabled;
}
export interface OffsideLine {
  defendingTeam: TeamId;
  attackingTeam: TeamId;
  x: number;
  distanceM: number;
  offsideIds: string[];
}
export function offsideForTeam(
  players: readonly BoardPiece[],
  ball: Point | undefined,
  defendingTeam: TeamId,
  lengthM: number,
  homeAttacksRight: boolean,
): OffsideLine {
  const goalOnLeft =
    defendingTeam === 'HOME' ? homeAttacksRight : !homeAttacksRight;
  const distance = (p: Point) => (goalOnLeft ? p.x : lengthM - p.x);
  const defenders = players
    .filter((p) => p.teamId === defendingTeam)
    .map(distance)
    .sort((a, b) => a - b);
  const ballDistance =
    ball && Number.isFinite(ball.x) ? distance(ball) : Infinity;
  const line = Math.max(
    0,
    Math.min(defenders[1] ?? Infinity, ballDistance, lengthM / 2),
  );
  const attackingTeam = defendingTeam === 'HOME' ? 'AWAY' : 'HOME';
  return {
    defendingTeam,
    attackingTeam,
    x: goalOnLeft ? line : lengthM - line,
    distanceM: line,
    offsideIds: players
      .filter((p) => p.teamId === attackingTeam && distance(p) < line - 1e-9)
      .map((p) => p.id),
  };
}
export function offsideLines(
  pieces: readonly BoardPiece[],
  pitch: PitchFormat,
  homeAttacksRight: boolean,
  includeOutside: boolean,
): OffsideLine[] {
  if (!offsideAvailable(pitch)) return [];
  const players = overlayPlayers(pieces, pitch, includeOutside),
    ball = pieces.find((p) => p.kind === 'BALL');
  return (['HOME', 'AWAY'] as const).map((team) =>
    offsideForTeam(players, ball, team, pitch.lengthM, homeAttacksRight),
  );
}
export function shownOffsideLines(
  lines: readonly OffsideLine[],
  target: OverlayOptions['offsideTarget'],
): OffsideLine[] {
  return lines.filter(
    (line) => target === 'BOTH' || line.defendingTeam === target,
  );
}
export function visiblePieces(
  pieces: readonly BoardPiece[],
  options: OverlayOptions,
): readonly BoardPiece[] {
  return options.awayTeam ? pieces : pieces.filter((p) => p.teamId !== 'AWAY');
}
export interface CoverCircle extends Point {
  id: string;
  teamId: TeamId;
  radiusM: number;
}
export function coverCircles(
  pieces: readonly BoardPiece[],
  defaultRadiusM: number,
): CoverCircle[] {
  return pieces.flatMap((p) => {
    const radiusM = p.coverRadiusM ?? defaultRadiusM;
    return p.kind === 'PLAYER' &&
      p.teamId &&
      Number.isFinite(radiusM) &&
      radiusM > 0
      ? [{ id: p.id, teamId: p.teamId, x: p.x, y: p.y, radiusM }]
      : [];
  });
}
export interface ZoneLine {
  start: Point;
  end: Point;
}
export function zoneLines(
  lengthM: number,
  widthM: number,
  mode: OverlayOptions['zones'],
): ZoneLine[] {
  if (mode === 'NONE') return [];
  const lines: ZoneLine[] = [];
  const divisions = mode === 'THIRDS' ? 3 : 5;
  for (let i = 1; i < divisions; i++)
    lines.push({
      start: { x: 0, y: (widthM * i) / divisions },
      end: { x: lengthM, y: (widthM * i) / divisions },
    });
  if (mode === 'THIRDS')
    for (let i = 1; i < 3; i++)
      lines.push({
        start: { x: (lengthM * i) / 3, y: 0 },
        end: { x: (lengthM * i) / 3, y: widthM },
      });
  return lines;
}
