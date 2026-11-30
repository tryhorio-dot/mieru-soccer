import { describe, it, expect } from 'vitest';
import { formationPositions } from '../../src/domain/board/positions';
import { initialPieces, movePiece } from '../../src/domain/board/model';
import { formats, formationFor } from '../../src/data/board';
import { BoardStore } from '../../src/board/store';

describe('初期配置のポジション名', () => {
  it('4-3-3でサイドバック・中央・左右のウイングを割り当てる', () => {
    const points = [
      { x: 0.05, y: 0.5, role: 'GK' },
      ...[0.2, 0.4, 0.6, 0.8].map((y) => ({ x: 0.2, y, role: 'DF' })),
      ...[0.25, 0.5, 0.75].map((y) => ({ x: 0.3, y, role: 'MF' })),
      ...[0.25, 0.5, 0.75].map((y) => ({ x: 0.45, y, role: 'FW' })),
    ] as const;
    // 配列で組み立てる場合も役割の型を制約する。
    const formation = points.map((p) => ({
      ...p,
      role: p.role as 'GK' | 'DF' | 'MF' | 'FW',
    }));
    expect(formationPositions(formation, true)).toEqual([
      'GK',
      'LB',
      'CB',
      'CB',
      'RB',
      'LM',
      'CM',
      'RM',
      'LW',
      'ST',
      'RW',
    ]);
    expect(formationPositions(formation, false)).toEqual([
      'GK',
      'RB',
      'CB',
      'CB',
      'LB',
      'RM',
      'CM',
      'LM',
      'RW',
      'ST',
      'LW',
    ]);
  });
  it('中盤が複数列なら後ろをDM、前をAMにする', () => {
    expect(
      formationPositions(
        [
          { x: 0.2, y: 0.5, role: 'MF' },
          { x: 0.4, y: 0.5, role: 'MF' },
        ],
        true,
      ),
    ).toEqual(['DM', 'AM']);
    expect(formationPositions([], true)).toEqual([]);
  });
  it('移動・向き変更・再配置・人数変更でもラベルとGKの役割を保つ', () => {
    const s = new BoardStore();
    const before = s.getSnapshot().pieces.find((p) => p.id === 'home-3')!;
    expect(before.position).toBe('CB');
    s.move(before.id, { x: 60, y: 2 });
    s.flipDirection();
    expect(
      s.getSnapshot().pieces.find((p) => p.id === before.id)?.position,
    ).toBe('CB');
    s.setCount('HOME', 11);
    expect(
      s
        .getSnapshot()
        .pieces.filter((p) => p.teamId === 'HOME')
        .every((p) => p.position),
    ).toBe(true);
    expect(s.getSnapshot().pieces.filter((p) => p.role === 'GK')).toHaveLength(
      2,
    );
  });
  it('番号を保持し、数字とポジションの切り替えで配置を変えない', () => {
    const s = new BoardStore();
    const pieces = s.getSnapshot().pieces;
    s.setOverlays({ labelMode: 'POSITION' });
    expect(s.getSnapshot().pieces).toBe(pieces);
    s.setOverlays({ labelMode: 'NUMBER' });
    expect(s.getSnapshot().pieces.map((p) => p.label)).toEqual(
      pieces.map((p) => p.label),
    );
    const initial = initialPieces(formats.F8, formationFor('F8'));
    expect(movePiece(initial, 'home-2', { x: 20, y: 10 })[1].position).toBe(
      initial[1].position,
    );
  });
});
