import type { BoardPiece, Point } from './model';
export interface Viewport {
  widthPx: number;
  heightPx: number;
  scale: number;
  originX: number;
  originY: number;
  rotated: boolean;
  lengthM: number;
  widthM: number;
  marginM: number;
}
export function createViewport(
  widthPx: number,
  heightPx: number,
  lengthM: number,
  widthM: number,
): Viewport {
  if (
    ![widthPx, heightPx, lengthM, widthM].every(
      (value) => Number.isFinite(value) && value > 0,
    )
  )
    throw new RangeError('描画サイズは正の有限値が必要です');
  const marginM = 5;
  const rotated = heightPx > widthPx;
  const worldWidth = (rotated ? widthM : lengthM) + marginM * 2;
  const worldHeight = (rotated ? lengthM : widthM) + marginM * 2;
  const scale = Math.min(widthPx / worldWidth, heightPx / worldHeight);
  return {
    widthPx,
    heightPx,
    scale,
    rotated,
    lengthM,
    widthM,
    marginM,
    originX: (widthPx - worldWidth * scale) / 2 + marginM * scale,
    originY: (heightPx - worldHeight * scale) / 2 + marginM * scale,
  };
}
export function toScreen(point: Point, view: Viewport): Point {
  return {
    x:
      view.originX +
      (view.rotated ? view.widthM - point.y : point.x) * view.scale,
    y: view.originY + (view.rotated ? point.x : point.y) * view.scale,
  };
}
export function toWorld(point: Point, view: Viewport): Point {
  const x = (point.x - view.originX) / view.scale,
    y = (point.y - view.originY) / view.scale;
  return view.rotated ? { x: y, y: view.widthM - x } : { x, y };
}
export function boundPosition(point: Point, view: Viewport): Point {
  const insetM = 16 / view.scale;
  return {
    x: Math.max(
      -view.marginM + insetM,
      Math.min(view.lengthM + view.marginM - insetM, point.x),
    ),
    y: Math.max(
      -view.marginM + insetM,
      Math.min(view.widthM + view.marginM - insetM, point.y),
    ),
  };
}
export function hitPiece(
  pieces: readonly BoardPiece[],
  point: Point,
  view: Viewport,
): BoardPiece | undefined {
  // 48pxの操作範囲を確保し、重なる場合は中心がいちばん近いコマを選ぶ。
  let nearest: BoardPiece | undefined,
    nearestDistance = 24;
  for (const piece of pieces) {
    const screen = toScreen(piece, view);
    const distance = Math.hypot(point.x - screen.x, point.y - screen.y);
    if (distance <= nearestDistance) {
      nearest = piece;
      nearestDistance = distance;
    }
  }
  return nearest;
}
