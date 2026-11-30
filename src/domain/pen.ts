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
