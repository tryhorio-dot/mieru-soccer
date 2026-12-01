import { mapAnnotation } from './annotations';
import type { PitchFormat } from './model';
import type { Annotation } from './annotations';
import type { BoardPiece, Point, TeamId } from './model';

export interface BoardStep {
  id: string;
  pieces: readonly BoardPiece[];
  annotations: readonly Annotation[];
  formationIds: Record<TeamId, string>;
}
export interface PlaybackSettings {
  speed: 'SLOW' | 'NORMAL' | 'FAST';
  loop: boolean;
  onionSkin: boolean;
}
export const playbackDefaults: PlaybackSettings = {
  speed: 'SLOW',
  loop: false,
  onionSkin: false,
};
export function interpolatePieces(
  from: readonly BoardPiece[],
  to: readonly BoardPiece[],
  progress: number,
): readonly BoardPiece[] {
  const amount = Math.max(0, Math.min(1, progress));
  const target = new Map(to.map((p) => [p.id, p]));
  return from.map((p) => {
    const next = target.get(p.id);
    return next
      ? {
          ...p,
          x: p.x + (next.x - p.x) * amount,
          y: p.y + (next.y - p.y) * amount,
        }
      : p;
  });
}
// 吸着した矢印は始点だけを追従させる。終点は説明先の場所として残す。
export function attachedAnnotations(
  annotations: readonly Annotation[],
  pieces: readonly BoardPiece[],
): readonly Annotation[] {
  const positions = new Map(pieces.map((p) => [p.id, p]));
  return annotations.map((a) => {
    if (a.type !== 'arrow' || !a.attachedPieceId) return a;
    const piece = positions.get(a.attachedPieceId);
    return piece ? { ...a, start: { x: piece.x, y: piece.y } } : a;
  });
}
export function nearestPiece(
  point: Point,
  pieces: readonly BoardPiece[],
  radiusM: number,
): BoardPiece | undefined {
  let nearest: BoardPiece | undefined,
    distance = radiusM;
  for (const piece of pieces) {
    const next = Math.hypot(piece.x - point.x, piece.y - point.y);
    if (next <= distance) {
      nearest = piece;
      distance = next;
    }
  }
  return nearest;
}

export function stepDuration(speed: PlaybackSettings['speed']): number {
  return { SLOW: 2000, NORMAL: 1000, FAST: 500 }[speed];
}
export function playbackFrame(steps: readonly BoardStep[], position: number) {
  const index = Math.min(steps.length - 1, Math.max(0, Math.floor(position)));
  const from = steps[index],
    to = steps[Math.min(index + 1, steps.length - 1)];
  const pieces = interpolatePieces(from.pieces, to.pieces, position - index);
  return {
    pieces,
    annotations: attachedAnnotations(from.annotations, pieces),
    index,
  };
}

// グラウンド変更を全場面と共通の書き込みへ同じ変換で適用する。
export function transformScenes(
  steps: readonly BoardStep[],
  shared: readonly Annotation[],
  from: PitchFormat,
  to: PitchFormat,
  flip = false,
) {
  const point = (p: Point): Point =>
    flip
      ? { x: from.lengthM - p.x, y: p.y }
      : {
          x: (p.x * to.lengthM) / from.lengthM,
          y: (p.y * to.widthM) / from.widthM,
        };
  return {
    steps: steps.map((step) => ({
      ...step,
      pieces: step.pieces.map((p) => ({ ...p, ...point(p) })),
      annotations: step.annotations.map((a) => mapAnnotation(a, point)),
    })),
    shared: shared.map((a) => mapAnnotation(a, point)),
  };
}
export function validAttachments(
  annotations: readonly Annotation[],
  pieces: readonly BoardPiece[],
) {
  const ids = new Set(pieces.map((p) => p.id));
  return attachedAnnotations(annotations, pieces).map((a) => {
    if (a.type !== 'arrow' || !a.attachedPieceId || ids.has(a.attachedPieceId))
      return a;
    const { attachedPieceId: removed, ...arrow } = a;
    void removed;
    return arrow;
  });
}
