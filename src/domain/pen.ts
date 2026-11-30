export interface InkPoint {
  x: number;
  y: number;
  pressure: number;
}
export interface InkStroke {
  points: InkPoint[];
}
export interface Drawing {
  strokes: InkStroke[];
}
export function toInkPoint(
  xPx: number,
  yPx: number,
  pixelsPerM: number,
  pressure: number,
): InkPoint {
  if (!(pixelsPerM > 0)) throw new RangeError('縮尺は正の値が必要です');
  return {
    x: xPx / pixelsPerM,
    y: yPx / pixelsPerM,
    pressure: Math.max(0, Math.min(1, pressure)),
  };
}
export function rejectTouch(
  now: number,
  lastPenAt: number,
  penNearby: boolean,
  width: number,
  height: number,
): boolean {
  return penNearby || now - lastPenAt < 500 || Math.max(width, height) >= 32;
}
export function isEraser(buttons: number): boolean {
  return (buttons & 34) !== 0;
}
export function hitsStroke(
  point: InkPoint,
  stroke: InkStroke,
  radiusM: number,
): boolean {
  return stroke.points.some((end, i) => {
    const start = stroke.points[Math.max(0, i - 1)];
    const dx = end.x - start.x,
      dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    const t =
      lengthSquared === 0
        ? 0
        : Math.max(
            0,
            Math.min(
              1,
              ((point.x - start.x) * dx + (point.y - start.y) * dy) /
                lengthSquared,
            ),
          );
    return (
      Math.hypot(point.x - start.x - t * dx, point.y - start.y - t * dy) <=
      radiusM
    );
  });
}

// 消しゴムの前回位置から今回位置までの軌跡と、線全体の近さを調べる。
export function sweepsStroke(
  from: InkPoint,
  to: InkPoint,
  stroke: InkStroke,
  radiusM: number,
): boolean {
  const distance = (point: InkPoint, a: InkPoint, b: InkPoint) => {
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared
      ? Math.max(
          0,
          Math.min(
            1,
            ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared,
          ),
        )
      : 0;
    return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
  };
  const cross = (a: InkPoint, b: InkPoint, p: InkPoint) =>
    (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  return stroke.points.some((b, index) => {
    const a = stroke.points[Math.max(0, index - 1)];
    const overlaps =
      Math.max(Math.min(from.x, to.x), Math.min(a.x, b.x)) <=
        Math.min(Math.max(from.x, to.x), Math.max(a.x, b.x)) &&
      Math.max(Math.min(from.y, to.y), Math.min(a.y, b.y)) <=
        Math.min(Math.max(from.y, to.y), Math.max(a.y, b.y));
    const intersects =
      overlaps &&
      cross(from, to, a) * cross(from, to, b) <= 0 &&
      cross(a, b, from) * cross(a, b, to) <= 0;
    return (
      intersects ||
      Math.min(
        distance(from, a, b),
        distance(to, a, b),
        distance(a, from, to),
        distance(b, from, to),
      ) <= radiusM
    );
  });
}
