export interface Point {
  x: number;
  y: number;
}
export type TeamId = 'HOME' | 'AWAY';
export type FormatId = 'F8' | 'F7' | 'F6' | 'F5S' | 'F5';
export interface PitchFormat {
  id: FormatId;
  players: number;
  lengthM: number;
  widthM: number;
  goalWidthM: number;
  goalHeightM: number;
  goalDepthM: number;
  offsideEnabled: boolean;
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
}
export interface BoardSnapshot {
  formatId: FormatId;
  pieces: readonly BoardPiece[];
  selectedId: string;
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
