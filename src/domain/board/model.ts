import { formationPositions } from './positions';
import type { PositionCode } from './positions';
export interface Point {
  x: number;
  y: number;
}
export type TeamId = 'HOME' | 'AWAY';
export type FormatId =
  'F8' | 'F7' | 'F6' | 'F5S' | 'F5' | 'F11' | 'F4' | 'CUSTOM';
export interface PitchFormat {
  id: FormatId;
  players: number;
  lengthM: number;
  widthM: number;
  goalWidthM: number;
  goalHeightM: number;
  goalDepthM: number;
  offsideEnabled: boolean;
  freeKickDistanceM?: number;
  lineBase?: import('./pitch-settings').LineBase;
  markings: {
    kind: 'FOOTBALL' | 'FUTSAL';
    centerRadiusM: number;
    cornerRadiusM: number;
    penaltyDepthM: number;
    penaltySideM: number;
    penaltyMarkM: number;
    penaltyArcM: number;
    goalAreaDepthM: number;
    goalAreaSideM: number;
    secondPenaltyMarkM: number;
    penaltyJoinWidthM: number;
    substitutionStartM: number;
    substitutionLengthM: number;
    pointRadiusM?: number;
    cornerDistanceM?: number;
  };
  source: string;
}
export interface FormationPoint extends Point {
  role: 'GK' | 'DF' | 'MF' | 'FW';
}
export interface BoardPiece extends Point {
  id: string;
  kind: 'PLAYER' | 'BALL';
  teamId?: TeamId;
  role?: FormationPoint['role'];
  label: string;
  coverRadiusM?: number;
  isMe?: boolean;
  meName?: string;
  bubble?: { text: string };
  position?: PositionCode;
}
export type PitchView = 'FULL' | 'HALF_ATTACK' | 'HALF_DEFENSE';
export interface Camera {
  zoom: number;
  center: Point;
}
export interface PieceAppearance {
  size: 'S' | 'M' | 'L';
  homeColor: string;
  awayColor: string;
  homeGkColor: string;
  awayGkColor: string;
  // 選手の描き方：TOKEN（丸と四角のコマ）／PIXEL（ドット絵の選手）。
  // ないときは PIXEL（2026-12-03 から。ティキタカ・れんしゅうと同じ人のアイコン）。
  players?: 'TOKEN' | 'PIXEL';
}
export const pixelPlayers = (a: PieceAppearance): boolean =>
  (a.players ?? 'PIXEL') === 'PIXEL';
export const defaultAppearance: PieceAppearance = {
  size: 'M',
  homeColor: '#1e5bd8',
  awayColor: '#c53b3b',
  homeGkColor: '#f6c849',
  awayGkColor: '#733e9d',
};
export interface BoardSnapshot {
  quizzes: readonly import('../quiz/quiz').Quiz[];
  steps: readonly import('./steps').BoardStep[];
  activeStepId: string;
  sharedAnnotations: readonly import('./annotations').Annotation[];
  playback: import('./steps').PlaybackSettings;
  pitch: PitchFormat;
  appearance: PieceAppearance;
  viewMode: PitchView;
  homeAttacksRight: boolean;
  camera: Camera;
  counts: Record<TeamId, number>;
  formationIds: Record<TeamId, string>;
  savedFormations: readonly import('./formations').SavedFormation[];
  formatId: FormatId;
  pieces: readonly BoardPiece[];
  selectedId: string;
  annotations: readonly import('./annotations').Annotation[];
  selectedAnnotationId: string | null;
  drawing: import('./annotations').DrawingOptions;
  annotationUndoCount: number;
  annotationRedoCount: number;
  overlays: import('./overlays').OverlayOptions;
}
export function initialPieces(
  format: PitchFormat,
  formation: readonly FormationPoint[],
): BoardPiece[] {
  if (formation.length !== format.players)
    throw new Error('人数と初期配置が一致しません');
  const players: BoardPiece[] = (['HOME', 'AWAY'] as const).flatMap((teamId) =>
    formation.map((point, index) => ({
      id: teamId.toLowerCase() + '-' + (index + 1),
      kind: 'PLAYER' as const,
      teamId,
      role: point.role,
      position: formationPositions(formation, teamId === 'HOME')[index],
      label: String(index + 1),
      x: (teamId === 'HOME' ? point.x : 1 - point.x) * format.lengthM,
      y: point.y * format.widthM,
    })),
  );
  return [
    ...players,
    {
      id: 'ball',
      kind: 'BALL',
      label: '',
      x: format.lengthM / 2,
      y: format.widthM / 2,
    },
  ];
}
export function movePiece(
  pieces: readonly BoardPiece[],
  id: string,
  point: Point,
): readonly BoardPiece[] {
  return pieces.map((piece) =>
    piece.id === id ? { ...piece, ...point } : piece,
  );
}
