import type { Point } from './model';
import type { InkPoint } from '../pen';

export type DrawingTool =
  | 'MOVE'
  | 'FREEHAND'
  | 'ARROW'
  | 'CURVE'
  | 'ELLIPSE'
  | 'RECT'
  | 'POLYGON'
  | 'TEXT'
  | 'ERASER';
export type ArrowStyle = 'run' | 'pass' | 'dribble';
export type TextSize = 'S' | 'M' | 'L';
export interface DrawingOptions {
  tool: DrawingTool;
  color: string;
  widthM: number;
  filled: boolean;
  pressure: boolean;
  fingerDraw: boolean;
  arrowStyle: ArrowStyle;
  textSize: TextSize;
  visible: boolean;
  legend: boolean;
  side: 'left' | 'right';
}
interface AnnotationBase {
  id: string;
  color: string;
  widthM: number;
}
export type Annotation =
  | (AnnotationBase & {
      type: 'freehand';
      points: readonly InkPoint[];
      pressure: boolean;
    })
  | (AnnotationBase & {
      type: 'arrow';
      start: Point;
      end: Point;
      control?: Point;
      style: ArrowStyle;
      attachedPieceId?: string;
    })
  | (AnnotationBase & {
      type: 'ellipse' | 'rect';
      start: Point;
      end: Point;
      filled: boolean;
    })
  | (AnnotationBase & { type: 'polygon'; points: readonly Point[] })
  | (AnnotationBase & {
      type: 'text';
      pos: Point;
      text: string;
      size: TextSize;
    });
export const drawingDefaults: DrawingOptions = {
  tool: 'MOVE',
  color: '#ffdf36',
  widthM: 0.3,
  filled: false,
  pressure: true,
  fingerDraw: false,
  arrowStyle: 'run',
  textSize: 'M',
  visible: true,
  legend: false,
  side: 'left',
};
export function mapAnnotation(
  a: Annotation,
  transform: (p: Point) => Point,
): Annotation {
  if (a.type === 'freehand')
    return { ...a, points: a.points.map((p) => ({ ...p, ...transform(p) })) };
  if (a.type === 'polygon') return { ...a, points: a.points.map(transform) };
  if (a.type === 'text') return { ...a, pos: transform(a.pos) };
  if (a.type === 'arrow')
    return {
      ...a,
      start: transform(a.start),
      end: transform(a.end),
      ...(a.control ? { control: transform(a.control) } : {}),
    };
  return { ...a, start: transform(a.start), end: transform(a.end) };
}
export function translateAnnotation(a: Annotation, delta: Point): Annotation {
  return mapAnnotation(a, (p) => ({ x: p.x + delta.x, y: p.y + delta.y }));
}
export function curvePoint(
  a: Extract<Annotation, { type: 'arrow' }>,
  t: number,
): Point {
  if (!a.control)
    return {
      x: a.start.x + (a.end.x - a.start.x) * t,
      y: a.start.y + (a.end.y - a.start.y) * t,
    };
  const u = 1 - t;
  return {
    x: u * u * a.start.x + 2 * u * t * a.control.x + t * t * a.end.x,
    y: u * u * a.start.y + 2 * u * t * a.control.y + t * t * a.end.y,
  };
}
export function textHeight(size: TextSize): number {
  return { S: 1.5, M: 2.3, L: 3.2 }[size];
}
export function annotationBounds(a: Annotation): {
  left: number;
  top: number;
  right: number;
  bottom: number;
} {
  const points =
    a.type === 'text'
      ? [
          a.pos,
          {
            x: a.pos.x + Array.from(a.text).length * textHeight(a.size),
            y: a.pos.y + textHeight(a.size) * 1.3,
          },
        ]
      : a.type === 'freehand' || a.type === 'polygon'
        ? a.points
        : a.type === 'arrow' && a.control
          ? [a.start, a.end, a.control]
          : [a.start, a.end];
  const bounds = {
    left: Infinity,
    top: Infinity,
    right: -Infinity,
    bottom: -Infinity,
  };
  for (const p of points) {
    bounds.left = Math.min(bounds.left, p.x);
    bounds.top = Math.min(bounds.top, p.y);
    bounds.right = Math.max(bounds.right, p.x);
    bounds.bottom = Math.max(bounds.bottom, p.y);
  }
  return points.length ? bounds : { left: 0, top: 0, right: 0, bottom: 0 };
}
export function annotationPath(a: Annotation): Point[] {
  if (a.type === 'freehand' || a.type === 'polygon')
    return [
      ...a.points,
      ...(a.type === 'polygon' && a.points.length ? [a.points[0]] : []),
    ];
  if (a.type === 'arrow')
    return Array.from({ length: a.control ? 49 : 2 }, (_, i) =>
      curvePoint(a, i / (a.control ? 48 : 1)),
    );
  const b = annotationBounds(a);
  if (a.type === 'ellipse')
    return Array.from({ length: 65 }, (_, i) => ({
      x:
        (b.left + b.right) / 2 +
        ((b.right - b.left) / 2) * Math.cos((i * Math.PI) / 32),
      y:
        (b.top + b.bottom) / 2 +
        ((b.bottom - b.top) / 2) * Math.sin((i * Math.PI) / 32),
    }));
  return [
    { x: b.left, y: b.top },
    { x: b.right, y: b.top },
    { x: b.right, y: b.bottom },
    { x: b.left, y: b.bottom },
    { x: b.left, y: b.top },
  ];
}
function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    d = dx * dx + dy * dy,
    t = d
      ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / d))
      : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
export function containsPolygon(p: Point, points: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i],
      b = points[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}
export function hitsAnnotation(
  a: Annotation,
  p: Point,
  toleranceM: number,
): boolean {
  const b = annotationBounds(a);
  if (a.type === 'text')
    return (
      p.x >= b.left - toleranceM &&
      p.x <= b.right + toleranceM &&
      p.y >= b.top - toleranceM &&
      p.y <= b.bottom + toleranceM
    );
  if (a.type === 'polygon' && containsPolygon(p, a.points)) return true;
  if (
    a.type === 'rect' &&
    a.filled &&
    p.x >= b.left &&
    p.x <= b.right &&
    p.y >= b.top &&
    p.y <= b.bottom
  )
    return true;
  if (a.type === 'ellipse' && a.filled) {
    const rx = (b.right - b.left) / 2,
      ry = (b.bottom - b.top) / 2;
    if (
      rx > 0 &&
      ry > 0 &&
      ((p.x - (b.left + b.right) / 2) / rx) ** 2 +
        ((p.y - (b.top + b.bottom) / 2) / ry) ** 2 <=
        1
    )
      return true;
  }
  const points = annotationPath(a),
    radius =
      toleranceM +
      a.widthM / 2 +
      (a.type === 'arrow' && a.style === 'dribble' ? a.widthM * 2 : 0);
  return points.some(
    (v, i) => segmentDistance(p, points[Math.max(0, i - 1)], v) <= radius,
  );
}
export function sweptAnnotation(
  a: Annotation,
  from: Point,
  to: Point,
  radiusM: number,
): boolean {
  if (hitsAnnotation(a, from, radiusM) || hitsAnnotation(a, to, radiusM))
    return true;
  const points = annotationPath(a);
  const cross = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return points.some((b, i) => {
    const c = points[Math.max(0, i - 1)];
    const overlap =
      Math.max(Math.min(from.x, to.x), Math.min(c.x, b.x)) <=
        Math.min(Math.max(from.x, to.x), Math.max(c.x, b.x)) &&
      Math.max(Math.min(from.y, to.y), Math.min(c.y, b.y)) <=
        Math.min(Math.max(from.y, to.y), Math.max(c.y, b.y));
    return (
      (overlap &&
        cross(from, to, c) * cross(from, to, b) <= 0 &&
        cross(c, b, from) * cross(c, b, to) <= 0) ||
      Math.min(
        segmentDistance(c, from, to),
        segmentDistance(b, from, to),
        segmentDistance(from, c, b),
        segmentDistance(to, c, b),
      ) <=
        radiusM + a.widthM / 2
    );
  });
}
export function createAnnotation(
  id: string,
  options: DrawingOptions,
  start: Point,
  end: Point,
): Annotation | null {
  const base = { id, color: options.color, widthM: options.widthM };
  if (options.tool === 'ARROW' || options.tool === 'CURVE') {
    const dx = end.x - start.x,
      dy = end.y - start.y;
    return {
      ...base,
      type: 'arrow',
      start,
      end,
      style: options.arrowStyle,
      ...(options.tool === 'CURVE'
        ? {
            control: {
              x: (start.x + end.x) / 2 - dy / 3,
              y: (start.y + end.y) / 2 + dx / 3,
            },
          }
        : {}),
    };
  }
  if (options.tool === 'ELLIPSE' || options.tool === 'RECT')
    return {
      ...base,
      type: options.tool === 'ELLIPSE' ? 'ellipse' : 'rect',
      start,
      end,
      filled: options.filled,
    };
  return null;
}
