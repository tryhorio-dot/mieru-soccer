import type { BoardPiece, Point } from './model';
export interface Viewport {
  zoom: number;
  bounds: { left: number; right: number; top: number; bottom: number };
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
    zoom: 1,
    bounds: { left: -5, right: lengthM + 5, top: -5, bottom: widthM + 5 },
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
      view.bounds.left + insetM,
      Math.min(view.bounds.right - insetM, point.x),
    ),
    y: Math.max(
      view.bounds.top + insetM,
      Math.min(view.bounds.bottom - insetM, point.y),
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
    if (
      piece.x < view.bounds.left ||
      piece.x > view.bounds.right ||
      piece.y < view.bounds.top ||
      piece.y > view.bounds.bottom
    )
      continue;
    const distance = Math.hypot(point.x - screen.x, point.y - screen.y);
    if (distance <= nearestDistance) {
      nearest = piece;
      nearestDistance = distance;
    }
  }
  return nearest;
}
