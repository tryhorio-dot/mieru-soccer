import type { BoardPiece, PitchFormat, Point } from './model';
import { onPitch } from './overlays';
export interface PassSettings {
  laneWidthM: number;
  laneGrowth: number;
  maxPassM: number;
  ownerId: string | null;
}
export const passDefaults: PassSettings = {
  laneWidthM: 1.5,
  laneGrowth: 0.05,
  maxPassM: 30,
  ownerId: null,
};
export type LaneStatus = 'OPEN' | 'RISK' | 'BLOCKED';
export interface PassLane {
  from: BoardPiece;
  to: BoardPiece;
  status: LaneStatus;
  widthM: number;
}
export function passStatus(
  start: Point,
  end: Point,
  opponents: readonly Point[],
  widthM: number,
): LaneStatus {
  const dx = end.x - start.x,
    dy = end.y - start.y,
    squared = dx * dx + dy * dy;
  if (squared < 1e-12) return 'OPEN';
  let status: LaneStatus = 'OPEN';
  for (const p of opponents) {
    const projection = ((p.x - start.x) * dx + (p.y - start.y) * dy) / squared;
    // 線分の延長上にいる相手は判定に入れない。
    if (projection < 0 || projection > 1) continue;
    const distance = Math.hypot(
      p.x - start.x - projection * dx,
      p.y - start.y - projection * dy,
    );
    if (distance <= widthM) return 'BLOCKED';
    if (distance <= widthM * 2) status = 'RISK';
  }
  return status;
}
export function ballOwner(
  pieces: readonly BoardPiece[],
  pitch: PitchFormat,
  ownerId: string | null,
): BoardPiece | undefined {
  const players = pieces.filter(
    (p) => p.kind === 'PLAYER' && p.teamId && onPitch(p, pitch),
  );
  if (ownerId) return players.find((p) => p.id === ownerId);
  const ball = pieces.find((p) => p.kind === 'BALL');
  if (!ball || !onPitch(ball, pitch)) return;
  let nearest: BoardPiece | undefined,
    distance = 1.5;
  // 同距離のときもID順で安定させる。
  for (const player of [...players].sort((a, b) => a.id.localeCompare(b.id))) {
    const next = Math.hypot(player.x - ball.x, player.y - ball.y);
    if (next <= distance && (!nearest || next < distance)) {
      nearest = player;
      distance = next;
    }
  }
  return nearest;
}
export function passLanes(
  pieces: readonly BoardPiece[],
  pitch: PitchFormat,
  settings: PassSettings,
): PassLane[] {
  const owner = ballOwner(pieces, pitch, settings.ownerId);
  if (!owner) return [];
  const players = pieces.filter(
    (p) => p.kind === 'PLAYER' && p.teamId && onPitch(p, pitch),
  );
  const opponents = players.filter((p) => p.teamId !== owner.teamId);
  return players
    .filter((p) => p.id !== owner.id && p.teamId === owner.teamId)
    .flatMap((to) => {
      const distance = Math.hypot(to.x - owner.x, to.y - owner.y);
      if (distance >= settings.maxPassM || distance < 1e-6) return [];
      const widthM = settings.laneWidthM + distance * settings.laneGrowth;
      return [
        {
          from: owner,
          to,
          status: passStatus(owner, to, opponents, widthM),
          widthM,
        },
      ];
    });
}
export function setPieceCircle(
  pieces: readonly BoardPiece[],
  pitch: PitchFormat,
  radiusM = pitch.freeKickDistanceM,
) {
  const ball = pieces.find((p) => p.kind === 'BALL');
  return ball &&
    radiusM !== undefined &&
    Number.isFinite(radiusM) &&
    radiusM > 0
    ? { x: ball.x, y: ball.y, radiusM }
    : null;
}
