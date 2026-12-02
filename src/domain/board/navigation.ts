import type { Camera, PitchFormat, PitchView, Point } from './model';
import { createViewport, toWorld, toScreen } from './viewport';
import type { Viewport } from './viewport';
export interface WorldBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export function viewBounds(
  pitch: PitchFormat,
  mode: PitchView,
  homeAttacksRight: boolean,
): WorldBounds {
  const attackRight =
    mode === 'HALF_ATTACK' ? homeAttacksRight : !homeAttacksRight;
  return {
    left: mode === 'FULL' || !attackRight ? -5 : pitch.lengthM / 2,
    right:
      mode === 'FULL' || attackRight ? pitch.lengthM + 5 : pitch.lengthM / 2,
    top: -5,
    bottom: pitch.widthM + 5,
  };
}
export function initialCamera(
  pitch: PitchFormat,
  mode: PitchView,
  homeAttacksRight: boolean,
): Camera {
  const bounds = viewBounds(pitch, mode, homeAttacksRight);
  return {
    zoom: 1,
    center: {
      x: (Math.max(0, bounds.left) + Math.min(pitch.lengthM, bounds.right)) / 2,
      y: pitch.widthM / 2,
    },
  };
}
export function boardViewport(
  widthPx: number,
  heightPx: number,
  pitch: PitchFormat,
  mode: PitchView,
  homeAttacksRight: boolean,
  camera: Camera,
  rotate?: boolean, // 向きを決めて描く（省くと 欄の形で決める）
): Viewport {
  const bounds = viewBounds(pitch, mode, homeAttacksRight);
  const base = createViewport(
    widthPx,
    heightPx,
    mode === 'FULL' ? pitch.lengthM : pitch.lengthM / 2,
    pitch.widthM,
    rotate,
  );
  const zoom = Math.max(1, Math.min(4, camera.zoom)),
    scale = base.scale * zoom;
  return {
    ...base,
    lengthM: pitch.lengthM,
    bounds,
    zoom,
    scale,
    originX:
      widthPx / 2 -
      (base.rotated ? pitch.widthM - camera.center.y : camera.center.x) * scale,
    originY:
      heightPx / 2 - (base.rotated ? camera.center.x : camera.center.y) * scale,
  };
}
export function cameraFor(view: Viewport): Camera {
  return {
    zoom: view.zoom,
    center: toWorld({ x: view.widthPx / 2, y: view.heightPx / 2 }, view),
  };
}
function boundCamera(camera: Camera, bounds: WorldBounds): Camera {
  return {
    zoom: camera.zoom,
    center: {
      x: Math.max(bounds.left, Math.min(bounds.right, camera.center.x)),
      y: Math.max(bounds.top, Math.min(bounds.bottom, camera.center.y)),
    },
  };
}
export function zoomCamera(
  view: Viewport,
  factor: number,
  anchor: Point,
): Camera {
  if (!Number.isFinite(factor) || factor <= 0) return cameraFor(view);
  const before = cameraFor(view),
    zoom = Math.max(1, Math.min(4, before.zoom * factor));
  const ratio = zoom / before.zoom,
    world = toWorld(anchor, view);
  return boundCamera(
    {
      zoom,
      center: {
        x: world.x + (before.center.x - world.x) / ratio,
        y: world.y + (before.center.y - world.y) / ratio,
      },
    },
    view.bounds,
  );
}
export function panCamera(view: Viewport, delta: Point): Camera {
  const before = cameraFor(view),
    a = toWorld({ x: 0, y: 0 }, view),
    b = toWorld(delta, view);
  return boundCamera(
    {
      ...before,
      center: {
        x: before.center.x + a.x - b.x,
        y: before.center.y + a.y - b.y,
      },
    },
    view.bounds,
  );
}
export function gestureCamera(
  view: Viewport,
  start: readonly [Point, Point],
  now: readonly [Point, Point],
): Camera {
  const distance = (pair: readonly [Point, Point]) =>
    Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y);
  const midpoint = (pair: readonly [Point, Point]) => ({
    x: (pair[0].x + pair[1].x) / 2,
    y: (pair[0].y + pair[1].y) / 2,
  });
  const oldMid = midpoint(start),
    mid = midpoint(now),
    factor = distance(start) < 2 ? 1 : distance(now) / distance(start);
  const camera = zoomCamera(view, Math.max(0.01, factor), oldMid);
  const ratio = camera.zoom / view.zoom;
  const scale = view.scale * ratio;
  const scaledView = {
    ...view,
    zoom: camera.zoom,
    scale,
    originX:
      view.widthPx / 2 -
      (view.rotated ? view.widthM - camera.center.y : camera.center.x) * scale,
    originY:
      view.heightPx / 2 -
      (view.rotated ? camera.center.x : camera.center.y) * scale,
  };
  return panCamera(scaledView, { x: mid.x - oldMid.x, y: mid.y - oldMid.y });
}
export function visiblePoint(point: Point, view: Viewport): boolean {
  const screen = toScreen(point, view);
  return (
    point.x >= view.bounds.left &&
    point.x <= view.bounds.right &&
    point.y >= view.bounds.top &&
    point.y <= view.bounds.bottom &&
    screen.x >= -24 &&
    screen.x <= view.widthPx + 24 &&
    screen.y >= -24 &&
    screen.y <= view.heightPx + 24
  );
}
export function screenBounds(view: Viewport): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const a = toScreen({ x: view.bounds.left, y: view.bounds.top }, view),
    b = toScreen({ x: view.bounds.right, y: view.bounds.bottom }, view);
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}
