import type { FormationPoint } from './model';
export type PositionCode =
  | 'GK'
  | 'CB'
  | 'LB'
  | 'RB'
  | 'DM'
  | 'CM'
  | 'AM'
  | 'LM'
  | 'RM'
  | 'LW'
  | 'RW'
  | 'ST';
export type PlayerLabelMode = 'NUMBER' | 'POSITION';

// 初期配置での役割・列・左右から割り当てる。移動中の座標からは再計算しない。
export function formationPositions(
  points: readonly FormationPoint[],
  attacksRight: boolean,
): PositionCode[] {
  const midfield = points.filter((p) => p.role === 'MF');
  const rows = [...new Set(midfield.map((p) => p.x))].sort((a, b) => a - b);
  return points.map((p) => {
    if (p.role === 'GK') return 'GK';
    const left = attacksRight ? p.y < 0.5 : p.y > 0.5;
    const wide = p.y <= 0.3 || p.y >= 0.7;
    if (p.role === 'DF') {
      const line = points.filter(
        (q) => q.role === 'DF' && Math.abs(q.x - p.x) < 0.001,
      );
      return line.length >= 4 && wide ? (left ? 'LB' : 'RB') : 'CB';
    }
    if (p.role === 'FW') return wide ? (left ? 'LW' : 'RW') : 'ST';
    if (wide) return left ? 'LM' : 'RM';
    if (rows.length > 1 && p.x === rows[0]) return 'DM';
    if (rows.length > 1 && p.x === rows[rows.length - 1]) return 'AM';
    return 'CM';
  });
}
