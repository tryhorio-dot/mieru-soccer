import type { BoardPiece, Point, TeamId } from './model';
export interface TerritoryCell {
  ids: readonly string[];
  teams: readonly TeamId[];
  site: Point;
  polygon: readonly Point[];
}
const EPS = 1e-9;
function clip(
  polygon: readonly Point[],
  nx: number,
  ny: number,
  limit: number,
): Point[] {
  const result: Point[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i],
      b = polygon[(i + 1) % polygon.length],
      fa = nx * a.x + ny * a.y - limit,
      fb = nx * b.x + ny * b.y - limit;
    if (fa <= EPS) result.push(a);
    if (fa <= EPS !== fb <= EPS) {
      const t = fa / (fa - fb);
      result.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return result.filter((p, i) => {
    const before = result[(i + result.length - 1) % result.length];
    return !before || Math.hypot(p.x - before.x, p.y - before.y) > EPS;
  });
}
export function voronoiCells(
  players: readonly BoardPiece[],
  lengthM: number,
  widthM: number,
  includeGk: boolean,
): TerritoryCell[] {
  if (!(
    Number.isFinite(lengthM) &&
    lengthM > 0 &&
    Number.isFinite(widthM) &&
    widthM > 0
  ))
    return [];
  const groups: { site: Point; ids: string[]; teams: TeamId[] }[] = [];
  for (const p of [...players].sort((a, b) => a.id.localeCompare(b.id))) {
    if (
      p.kind !== 'PLAYER' ||
      !p.teamId ||
      (!includeGk && p.role === 'GK') ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y)
    )
      continue;
    const same = groups.find(
      (g) => Math.hypot(g.site.x - p.x, g.site.y - p.y) < EPS,
    );
    if (same) {
      same.ids.push(p.id);
      if (!same.teams.includes(p.teamId)) same.teams.push(p.teamId);
    } else
      groups.push({ site: { x: p.x, y: p.y }, ids: [p.id], teams: [p.teamId] });
  }
  return groups
    .map((g) => {
      let polygon: Point[] = [
        { x: 0, y: 0 },
        { x: lengthM, y: 0 },
        { x: lengthM, y: widthM },
        { x: 0, y: widthM },
      ];
      for (const other of groups) {
        if (other === g) continue;
        const nx = other.site.x - g.site.x,
          ny = other.site.y - g.site.y;
        polygon = clip(
          polygon,
          nx,
          ny,
          (nx * (g.site.x + other.site.x)) / 2 +
            (ny * (g.site.y + other.site.y)) / 2,
        );
        if (!polygon.length) break;
      }
      return {
        ...g,
        polygon: polygon.map((p) => ({
          x: Math.max(0, Math.min(lengthM, p.x)),
          y: Math.max(0, Math.min(widthM, p.y)),
        })),
      };
    })
    .filter((g) => g.polygon.length >= 3);
}
export function polygonArea(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}
