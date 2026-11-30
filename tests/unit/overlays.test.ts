import {
  initialCoverRadiusM,
  includeOutsidePlayers,
} from '../../src/data/overlay-defaults';
import { describe, it, expect } from 'vitest';
import {
  offsideForTeam,
  offsideLines,
  offsideAvailable,
  overlayPlayers,
  coverCircles,
  zoneLines,
  defaultOverlays,
  visiblePieces,
  shownOffsideLines,
} from '../../src/domain/board/overlays';
import { voronoiCells, polygonArea } from '../../src/domain/board/voronoi';
import type { BoardPiece, TeamId } from '../../src/domain/board/model';
import { formats } from '../../src/data/board';
import { BoardStore } from '../../src/board/store';
function player(
  id: string,
  teamId: TeamId,
  x: number,
  y = 20,
  role: 'GK' | 'DF' = 'DF',
): BoardPiece {
  return { id, kind: 'PLAYER', teamId, x, y, label: id, role };
}
describe('M4 オフサイドの仕様テスト', () => {
  for (const homeRight of [true, false]) {
    const x = (d: number) => (homeRight ? d : 68 - d);
    for (const [name, distances, ball, expected] of [
      ['ふつう', [2, 15], 40, 15],
      ['GKが前に出る', [5, 12], 40, 12],
      ['みんな高い位置', [30, 40], 50, 34],
      ['ボールのほうが深い', [2, 20], 10, 10],
      ['守備側が1人だけ', [2], 40, 34],
    ] as const)
      it(name + '・攻撃方向' + homeRight, () => {
        const pieces = distances.map((d, i) =>
          player('h' + i, 'HOME', x(d), 20, i === 0 ? 'GK' : 'DF'),
        );
        const line = offsideForTeam(
          pieces,
          { x: x(ball), y: 20 },
          'HOME',
          68,
          homeRight,
        );
        expect(line.distanceM).toBe(expected);
        expect(line.x).toBe(x(expected));
      });
    it('ライン上は含めず、よりゴールに近い選手だけを示す・' + homeRight, () => {
      const pieces = [
        player('gk', 'HOME', x(2)),
        player('df', 'HOME', x(15)),
        player('on', 'AWAY', x(15)),
        player('off', 'AWAY', x(14)),
        player('own', 'AWAY', x(40)),
      ];
      expect(
        offsideForTeam(pieces, { x: x(40), y: 20 }, 'HOME', 68, homeRight)
          .offsideIds,
      ).toEqual(['off']);
    });
  }
  it('相手側の守備ライン・対象チーム・ボール不在とゴール外を扱う', () => {
    const pieces = [
      player('a', 'AWAY', 66),
      player('b', 'AWAY', 53),
      player('off', 'HOME', 56),
    ];
    const result = offsideForTeam(pieces, { x: 28, y: 20 }, 'AWAY', 68, true);
    expect(result).toMatchObject({
      x: 53,
      distanceM: 15,
      offsideIds: ['off'],
      attackingTeam: 'HOME',
    });
    expect(offsideForTeam([], undefined, 'HOME', 68, true).x).toBe(34);
    expect(offsideForTeam([], { x: -4, y: 20 }, 'HOME', 68, true).x).toBe(0);
    const lines = offsideLines(pieces, formats.F8, true, false);
    expect(shownOffsideLines(lines, 'AWAY')).toHaveLength(1);
    expect(shownOffsideLines(lines, 'BOTH')).toHaveLength(2);
  });
  it('フットサルとオフサイドなしの人数制は無効、カスタムは設定に従う', () => {
    expect(offsideAvailable({ ...formats.F5, offsideEnabled: true })).toBe(
      false,
    );
    expect(offsideLines([], formats.F6, true, false)).toEqual([]);
    expect(offsideAvailable({ ...formats.CUSTOM, offsideEnabled: true })).toBe(
      true,
    );
  });
  it('グラウンド外を含めるかは指定どおりにし、相手の表示切替は計算を変えない', () => {
    const pieces = [
      player('gk', 'HOME', 2),
      player('df', 'HOME', 15),
      player('bench', 'HOME', 3, -1),
      { id: 'ball', kind: 'BALL' as const, label: '', x: 40, y: 20 },
    ];
    expect(offsideLines(pieces, formats.F8, true, false)[0].distanceM).toBe(15);
    expect(offsideLines(pieces, formats.F8, true, true)[0].distanceM).toBe(3);
    expect(overlayPlayers(pieces, formats.F8, false)).toHaveLength(2);
    const o = { ...defaultOverlays(5), awayTeam: false };
    expect(visiblePieces([...pieces, player('a', 'AWAY', 55)], o)).toHaveLength(
      4,
    );
    expect(offsideLines(pieces, formats.F8, true, false)[0].distanceM).toBe(15);
  });
});
describe('M4 のカバー円と区分け', () => {
  it('合意した初期半径2mとベンチ除外を使い、半径を変更できる', () => {
    expect(initialCoverRadiusM).toBe(2);
    expect(includeOutsidePlayers).toBe(false);
    const store = new BoardStore();
    expect(store.getSnapshot().overlays.coverRadiusM).toBe(2);
    store.setOverlays({ coverRadiusM: 4 });
    expect(store.getSnapshot().overlays.coverRadiusM).toBe(4);
  });
  it('選手別の半径を優先し、ボールを含めず、不正半径を無視する', () => {
    const pieces = [
      player('a', 'HOME', 10),
      { ...player('b', 'AWAY', 50), coverRadiusM: 3 },
      { ...player('bad', 'HOME', 20), coverRadiusM: -1 },
    ];
    expect(coverCircles(pieces, 5).map((p) => p.radiusM)).toEqual([5, 3]);
    const store = new BoardStore();
    store.setCoverRadius('home-2', 7);
    store.setCount('HOME', 7);
    expect(
      store.getSnapshot().pieces.find((p) => p.id === 'home-2')?.coverRadiusM,
    ).toBe(7);
    store.setCoverRadius('home-2', null);
    expect(
      store.getSnapshot().pieces.find((p) => p.id === 'home-2')?.coverRadiusM,
    ).toBeUndefined();
    store.setOverlays({ coverRadiusM: NaN });
    expect(Number.isFinite(store.getSnapshot().overlays.coverRadiusM)).toBe(
      true,
    );
  });
  it('3×3と5レーンの寸法はメートルで求める', () => {
    expect(zoneLines(60, 40, 'THIRDS')).toHaveLength(4);
    expect(zoneLines(60, 40, 'THIRDS')[2]).toEqual({
      start: { x: 20, y: 0 },
      end: { x: 20, y: 40 },
    });
    expect(zoneLines(60, 40, 'FIVE_LANES').map((l) => l.start.y)).toEqual([
      8, 16, 24, 32,
    ]);
    expect(zoneLines(60, 40, 'NONE')).toEqual([]);
  });
});
describe('M4 のボロノイ', () => {
  it('2人の中間で分割し、全体の面積を過不足なく保つ', () => {
    const cells = voronoiCells(
      [player('a', 'HOME', 10, 20), player('b', 'AWAY', 50, 20)],
      60,
      40,
      true,
    );
    expect(cells).toHaveLength(2);
    expect(cells.map((c) => polygonArea(c.polygon))).toEqual([1200, 1200]);
    expect(cells[0].polygon.every((p) => p.x <= 30)).toBe(true);
  });
  it('同じ位置は1領域にまとめ、異なるチームの重なりを表せる', () => {
    const cells = voronoiCells(
      [player('b', 'AWAY', 20, 20), player('a', 'HOME', 20, 20)],
      60,
      40,
      true,
    );
    expect(cells).toHaveLength(1);
    expect(cells[0].ids).toEqual(['a', 'b']);
    expect(cells[0].teams).toEqual(['HOME', 'AWAY']);
    expect(polygonArea(cells[0].polygon)).toBe(2400);
  });
  it('GKを外せて、0人・1人・一直線・境界上でも壊れない', () => {
    expect(voronoiCells([], 60, 40, true)).toEqual([]);
    const pieces = [
      player('gk', 'HOME', 0, 20, 'GK'),
      player('a', 'HOME', 20, 20),
      player('b', 'AWAY', 40, 20),
      player('c', 'AWAY', 60, 20),
    ];
    const cells = voronoiCells(pieces, 60, 40, false);
    expect(cells).toHaveLength(3);
    expect(cells.reduce((s, c) => s + polygonArea(c.polygon), 0)).toBeCloseTo(
      2400,
    );
    expect(voronoiCells([pieces[0]], 60, 40, false)).toEqual([]);
    expect(voronoiCells([pieces[0]], 60, 40, true)[0].polygon).toHaveLength(4);
  });
  it('22人の領域はグラウンドからはみ出さず、各領域の中は所有者が最も近い', () => {
    const pieces = Array.from({ length: 22 }, (_, i) =>
      player(
        String(i),
        i % 2 ? 'HOME' : 'AWAY',
        3 + (i % 6) * 18,
        3 + Math.floor(i / 6) * 19,
      ),
    );
    const cells = voronoiCells(pieces, 105, 68, true);
    expect(cells.reduce((s, c) => s + polygonArea(c.polygon), 0)).toBeCloseTo(
      105 * 68,
      7,
    );
    for (const cell of cells)
      for (const p of cell.polygon) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(105);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(68);
        const d = (p.x - cell.site.x) ** 2 + (p.y - cell.site.y) ** 2;
        for (const other of pieces)
          expect(d).toBeLessThanOrEqual(
            (p.x - other.x) ** 2 + (p.y - other.y) ** 2 + 1e-6,
          );
      }
  });
});
