import { describe, it, expect } from 'vitest';
import {
  hitsStroke,
  sweepsStroke,
  isEraser,
  rejectTouch,
  toInkPoint,
} from '../../src/domain/pen';
describe('ペン試作の入力処理', () => {
  it('座標をメートルにし、筆圧を範囲内に収める', () => {
    expect(toInkPoint(120, 60, 60, 1.5)).toEqual({ x: 2, y: 1, pressure: 1 });
    expect(toInkPoint(120, 60, 30, -1)).toEqual({ x: 4, y: 2, pressure: 0 });
    expect(() => toInkPoint(1, 1, 0, 0)).toThrow();
  });
  it('ホバー中と離れて500ms未満は指を抑止する', () => {
    expect(rejectTouch(1000, 0, true, 1, 1)).toBe(true);
    expect(rejectTouch(1499, 1000, false, 1, 1)).toBe(true);
    expect(rejectTouch(1500, 1000, false, 1, 1)).toBe(false);
    expect(rejectTouch(1501, 1000, false, 32, 1)).toBe(true);
    expect(rejectTouch(1501, 1000, false, 1, 40)).toBe(true);
  });
  it('主ボタン以外のペンボタン・消しゴムを識別する', () => {
    expect(isEraser(1)).toBe(false);
    for (const buttons of [2, 3, 32, 33]) expect(isEraser(buttons)).toBe(true);
  });
  it('消しゴムは線分の間・端点・1点の線に当たり、遠い線を消さない', () => {
    const a = { x: 1, y: 1, pressure: 0.5 },
      b = { ...a, x: 5 };
    expect(hitsStroke({ ...a, x: 3 }, { points: [a, b] }, 0.1)).toBe(true);
    expect(hitsStroke({ ...a, x: 5.05 }, { points: [a, b] }, 0.1)).toBe(true);
    expect(hitsStroke({ ...a, y: 2 }, { points: [a, b] }, 0.1)).toBe(false);
    expect(hitsStroke(a, { points: [a] }, 0.1)).toBe(true);
    expect(hitsStroke(a, { points: [] }, 0.1)).toBe(false);
  });
});

describe('消しゴムの移動軌跡', () => {
  const p = (x: number, y: number) => ({ x, y, pressure: 0.5 });
  const stroke = { points: [p(1, 2), p(5, 2)] };
  it('入力点の間で交差した線を消す', () => {
    expect(sweepsStroke(p(3, 0), p(3, 4), stroke, 0.1)).toBe(true);
    expect(sweepsStroke(p(0, 2), p(6, 2), stroke, 0.1)).toBe(true);
  });
  it('近い平行線と端点・1点の線を判定し、遠い線や空データは消さない', () => {
    expect(sweepsStroke(p(0, 2.05), p(6, 2.05), stroke, 0.1)).toBe(true);
    expect(sweepsStroke(p(0, 3), p(6, 3), stroke, 0.1)).toBe(false);
    expect(sweepsStroke(p(6, 2), p(7, 2), stroke, 0.1)).toBe(false);
    expect(sweepsStroke(p(1, 2), p(1, 2), stroke, 0.1)).toBe(true);
    expect(sweepsStroke(p(3, 0), p(3, 4), { points: [p(3, 2)] }, 0.1)).toBe(
      true,
    );
    expect(sweepsStroke(p(3, 0), p(3, 4), { points: [] }, 0.1)).toBe(false);
  });
});
