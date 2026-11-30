import { describe, expect, it } from 'vitest';
import {
  createViewport,
  toScreen,
  toWorld,
  boundPosition,
  hitPiece,
} from '../../src/domain/board/viewport';
import { initialPieces, movePiece } from '../../src/domain/board/model';
import { pitchMarks } from '../../src/domain/board/pitch';
import { formats, formationFor, formatIds } from '../../src/data/board';
describe('ボードの座標変換', () => {
  it('横向きは10px/mで余白50px、縦向きは時計回りに回転する', () => {
    const landscape = createViewport(780, 600, 68, 50);
    expect(landscape.scale).toBe(10);
    expect(toScreen({ x: 0, y: 0 }, landscape)).toEqual({ x: 50, y: 50 });
    expect(toScreen({ x: 68, y: 50 }, landscape)).toEqual({ x: 730, y: 550 });
    const portrait = createViewport(600, 780, 68, 50);
    expect(portrait.rotated).toBe(true);
    expect(toScreen({ x: 0, y: 0 }, portrait)).toEqual({ x: 550, y: 50 });
    expect(toScreen({ x: 68, y: 50 }, portrait)).toEqual({ x: 50, y: 730 });
  });
  it('縦横・リサイズ・ベンチの位置でも往復して同じメートル座標へ戻る', () => {
    for (const [width, height] of [
      [312, 530],
      [1152, 530],
      [900, 380],
    ]) {
      const view = createViewport(width, height, 68, 50);
      for (const point of [
        { x: 0, y: 0 },
        { x: 12.34, y: 45.67 },
        { x: 68, y: 50 },
        { x: -2, y: 51 },
      ]) {
        const restored = toWorld(toScreen(point, view), view);
        expect(restored.x).toBeCloseTo(point.x, 10);
        expect(restored.y).toBeCloseTo(point.y, 10);
      }
    }
  });
  it('無効な寸法を受け付けない', () => {
    for (const width of [0, -1, NaN, Infinity])
      expect(() => createViewport(width, 500, 68, 50)).toThrow();
  });
  it('コマを余白の中に収める', () => {
    const view = createViewport(780, 600, 68, 50);
    expect(boundPosition({ x: -100, y: 100 }, view)).toEqual({
      x: -3.4,
      y: 53.4,
    });
    expect(boundPosition({ x: 10, y: 20 }, view)).toEqual({ x: 10, y: 20 });
  });
  it('48pxの範囲でいちばん近いコマを選ぶ', () => {
    const pieces = [
      { id: 'one', kind: 'BALL' as const, label: '', x: 10, y: 10 },
      { id: 'two', kind: 'BALL' as const, label: '', x: 12, y: 10 },
    ];
    const view = createViewport(780, 600, 68, 50);
    expect(hitPiece(pieces, { x: 159, y: 150 }, view)?.id).toBe('one');
    expect(hitPiece(pieces, { x: 173, y: 150 }, view)?.id).toBe('two');
    expect(hitPiece(pieces, { x: 200, y: 200 }, view)).toBeUndefined();
  });
});
describe('優先度Aのグラウンドと基本配置', () => {
  it('仕様書の人数・寸法・ゴールと一致する', () => {
    expect(formatIds.slice(0, 5)).toEqual(['F8', 'F7', 'F6', 'F5S', 'F5']);
    expect(
      formatIds.slice(0, 5).map((id) => {
        const f = formats[id];
        return [
          f.players,
          f.lengthM,
          f.widthM,
          f.goalWidthM,
          f.goalHeightM,
          f.offsideEnabled,
        ];
      }),
    ).toEqual([
      [8, 68, 50, 5, 2.15, true],
      [7, 55, 40, 5, 2.15, true],
      [6, 45, 30, 5, 2.15, false],
      [5, 35, 25, 5, 2.15, false],
      [5, 40, 20, 3, 2, false],
    ]);
  });
  for (const id of formatIds)
    it(id + 'の両チームとボールをメートルで配置する', () => {
      const f = formats[id],
        pieces = initialPieces(f, formationFor(id));
      expect(pieces).toHaveLength(f.players * 2 + 1);
      expect(new Set(pieces.map((piece) => piece.id)).size).toBe(pieces.length);
      expect(pieces.filter((piece) => piece.role === 'GK')).toHaveLength(2);
      expect(pieces.at(-1)).toMatchObject({
        id: 'ball',
        x: f.lengthM / 2,
        y: f.widthM / 2,
      });
      for (const piece of pieces) {
        expect(piece.x).toBeGreaterThanOrEqual(0);
        expect(piece.x).toBeLessThanOrEqual(f.lengthM);
        expect(piece.y).toBeGreaterThanOrEqual(0);
        expect(piece.y).toBeLessThanOrEqual(f.widthM);
      }
      expect(pieces[0].x + pieces[f.players].x).toBeCloseTo(f.lengthM);
    });
  it('コマの移動で元の配列を書き換えない', () => {
    const original = initialPieces(formats.F8, formationFor('F8'));
    const next = movePiece(original, 'ball', { x: 10, y: 20 });
    expect(original.at(-1)?.x).toBe(34);
    expect(next.at(-1)).toMatchObject({ x: 10, y: 20 });
    expect(next[0]).toBe(original[0]);
    expect(() => initialPieces(formats.F8, [])).toThrow();
  });
});
describe('競技場のライン', () => {
  it('8人制のエリア・円・マーク・交代ゾーンを規定の位置に置く', () => {
    const marks = pitchMarks(formats.F8),
      get = (id: string) => marks.find((mark) => mark.id === id);
    expect(get('left-penalty-area')).toMatchObject({
      x: 0,
      y: 10.5,
      width: 12,
      height: 29,
    });
    expect(get('right-penalty-area')).toMatchObject({
      x: 56,
      y: 10.5,
      width: 12,
      height: 29,
    });
    expect(get('left-goal-area')).toMatchObject({
      width: 4,
      height: 13,
      y: 18.5,
    });
    expect(get('left-penalty-mark')).toMatchObject({ x: 8, y: 25 });
    expect(get('right-penalty-mark')).toMatchObject({ x: 60, y: 25 });
    expect(get('center-circle')).toMatchObject({ radius: 7 });
    expect(get('corner-0')).toMatchObject({ radius: 1 });
    expect(get('substitution-0')).toMatchObject({ x1: 31, x2: 37 });
    const arc = get('left-penalty-arc');
    if (arc?.type !== 'arc') throw new Error('アークがありません');
    expect(arc.x + arc.radius * Math.cos(arc.end)).toBeCloseTo(12);
  });
  it('フットサルは四分円6mと直線3.16mでペナルティエリアを作る', () => {
    const marks = pitchMarks(formats.F5),
      get = (id: string) => marks.find((mark) => mark.id === id);
    expect(get('left-penalty-top')).toMatchObject({ x: 0, y: 8.42, radius: 6 });
    const front = get('left-penalty-front');
    if (front?.type !== 'line') throw new Error('ペナルティエリアがありません');
    expect(front.x1).toBe(6);
    expect(front.y2 - front.y1).toBeCloseTo(3.16);
    expect(get('right-penalty-front')).toMatchObject({ x1: 34, x2: 34 });
    expect(get('left-penalty-mark')).toMatchObject({ x: 6 });
    expect(get('left-second-penalty-mark')).toMatchObject({ x: 10 });
    expect(get('center-circle')).toMatchObject({ radius: 3 });
    expect(get('corner-0')).toMatchObject({ radius: 0.25 });
    expect(get('substitution-0')).toMatchObject({ x1: 10, x2: 15 });
    expect(get('substitution-1')).toMatchObject({ x1: 25, x2: 30 });
    expect(get('left-goal-area')).toBeUndefined();
  });
});
