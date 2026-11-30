import { describe, it, expect } from 'vitest';
import {
  annotationBounds,
  annotationPath,
  containsPolygon,
  createAnnotation,
  curvePoint,
  drawingDefaults,
  hitsAnnotation,
  mapAnnotation,
  sweptAnnotation,
  textHeight,
  translateAnnotation,
} from '../../src/domain/board/annotations';
import type { Annotation } from '../../src/domain/board/annotations';
import { BoardStore } from '../../src/board/store';
import { formats } from '../../src/data/board';
const line: Annotation = {
  id: 'a',
  type: 'arrow',
  start: { x: 10, y: 10 },
  end: { x: 30, y: 10 },
  color: '#fff',
  widthM: 0.3,
  style: 'pass',
};
describe('M3 の形状と当たり判定', () => {
  it('直線と曲線を作り、制御点で曲がり方が変わる', () => {
    const a = createAnnotation(
      'a',
      { ...drawingDefaults, tool: 'CURVE' },
      { x: 0, y: 0 },
      { x: 12, y: 0 },
    )!;
    expect(a.type).toBe('arrow');
    if (a.type !== 'arrow') throw new Error();
    expect(curvePoint(a, 0)).toEqual(a.start);
    expect(curvePoint(a, 1)).toEqual(a.end);
    expect(curvePoint(a, 0.5)).toEqual({ x: 6, y: 2 });
    expect(annotationPath(a)).toHaveLength(49);
    expect(hitsAnnotation(a, { x: 6, y: 2 }, 0.1)).toBe(true);
    expect(hitsAnnotation(a, { x: 6, y: 0 }, 0.1)).toBe(false);
    expect(
      createAnnotation(
        'x',
        { ...drawingDefaults, tool: 'MOVE' },
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ),
    ).toBeNull();
  });
  it('形状の中と枠を区別して選択する', () => {
    const rect: Annotation = {
      id: 'r',
      type: 'rect',
      start: { x: 20, y: 20 },
      end: { x: 10, y: 10 },
      filled: false,
      color: '#fff',
      widthM: 0.2,
    };
    expect(hitsAnnotation(rect, { x: 15, y: 15 }, 0.1)).toBe(false);
    expect(
      hitsAnnotation({ ...rect, filled: true }, { x: 15, y: 15 }, 0.1),
    ).toBe(true);
    expect(hitsAnnotation(rect, { x: 10, y: 15 }, 0.1)).toBe(true);
    const ellipse: Annotation = { ...rect, type: 'ellipse', filled: true };
    expect(hitsAnnotation(ellipse, { x: 15, y: 15 }, 0.1)).toBe(true);
    expect(hitsAnnotation(ellipse, { x: 10, y: 10 }, 0.1)).toBe(false);
    const polygon: Annotation = {
      id: 'p',
      type: 'polygon',
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 0, y: 10 },
      ],
      color: '#fff',
      widthM: 0.2,
    };
    expect(containsPolygon({ x: 2, y: 2 }, polygon.points)).toBe(true);
    expect(hitsAnnotation(polygon, { x: 2, y: 2 }, 0.1)).toBe(true);
    expect(hitsAnnotation(polygon, { x: 9, y: 9 }, 0.1)).toBe(false);
  });
  it('速い消しゴムが線をまたいだときも丸ごと消し、延長線は含めない', () => {
    expect(sweptAnnotation(line, { x: 20, y: 0 }, { x: 20, y: 20 }, 0.2)).toBe(
      true,
    );
    expect(sweptAnnotation(line, { x: 40, y: 0 }, { x: 40, y: 20 }, 0.2)).toBe(
      false,
    );
    const dot: Annotation = {
      id: 'd',
      type: 'freehand',
      color: '#fff',
      widthM: 0.3,
      pressure: true,
      points: [{ x: 20, y: 10, pressure: 0.7 }],
    };
    expect(sweptAnnotation(dot, { x: 10, y: 10 }, { x: 30, y: 10 }, 0.2)).toBe(
      true,
    );
  });
  it('移動と倍率変換は筆圧・曲線・文字を保持し、元の書き込みを変えない', () => {
    const moved = translateAnnotation(line, { x: 5, y: 3 });
    expect(moved).toMatchObject({
      start: { x: 15, y: 13 },
      end: { x: 35, y: 13 },
      style: 'pass',
    });
    expect(line.start).toEqual({ x: 10, y: 10 });
    const ink: Annotation = {
      id: 'i',
      type: 'freehand',
      color: '#fff',
      widthM: 0.3,
      pressure: true,
      points: [{ x: 1, y: 2, pressure: 0.8 }],
    };
    expect(
      mapAnnotation(ink, (p) => ({ x: p.x * 2, y: p.y * 3 })),
    ).toMatchObject({ points: [{ x: 2, y: 6, pressure: 0.8 }] });
    const text: Annotation = {
      id: 't',
      type: 'text',
      color: '#fff',
      widthM: 0.3,
      pos: { x: 4, y: 5 },
      text: 'まえ',
      size: 'M',
    };
    expect(annotationBounds(text)).toEqual({
      left: 4,
      top: 5,
      right: 8.6,
      bottom: 7.99,
    });
    expect(textHeight('L')).toBeGreaterThan(textHeight('S'));
    expect(hitsAnnotation(text, { x: 5, y: 6 }, 0)).toBe(true);
  });
});
describe('M3 の書き込みの状態', () => {
  it('書き込みの消去を戻せて、コマは変わらない', () => {
    const store = new BoardStore(),
      pieces = store.getSnapshot().pieces;
    store.setAnnotations([line], 'a');
    store.setAnnotations([]);
    expect(store.getSnapshot().annotations).toHaveLength(0);
    store.undoAnnotation();
    expect(store.getSnapshot().annotations).toEqual([line]);
    store.undoAnnotation(true);
    expect(store.getSnapshot().annotations).toHaveLength(0);
    expect(store.getSnapshot().pieces).toBe(pieces);
  });
  it('寸法変更と攻撃方向反転で書き込みと履歴も追従する', () => {
    const store = new BoardStore();
    store.setAnnotations([line]);
    store.setPitch({ ...formats.F8, lengthM: 136, widthM: 100 });
    expect(store.getSnapshot().annotations[0]).toMatchObject({
      start: { x: 20, y: 20 },
    });
    store.flipDirection();
    expect(store.getSnapshot().annotations[0]).toMatchObject({
      start: { x: 116, y: 20 },
    });
    store.undoAnnotation();
    expect(store.getSnapshot().annotations[0]).toMatchObject({
      start: { x: 20, y: 20 },
    });
    store.undoAnnotation();
    expect(store.getSnapshot().pitch.lengthM).toBe(68);
    store.undoAnnotation();
    expect(store.getSnapshot().annotations).toHaveLength(0);
    store.undoAnnotation(true);
    store.undoAnnotation(true);
    store.undoAnnotation(true);
    expect(store.getSnapshot().annotations[0]).toMatchObject({
      start: { x: 116, y: 20 },
    });
    store.reset('F4');
    expect(store.getSnapshot().annotations).toHaveLength(1);
    store.reset();
    expect(store.getSnapshot().annotations).toHaveLength(1);
  });
  it('履歴は100回に制限し、新しい操作でやり直しを消す', () => {
    const store = new BoardStore();
    for (let i = 0; i < 110; i++)
      store.setAnnotations([{ ...line, id: String(i) }]);
    expect(store.getSnapshot().annotationUndoCount).toBe(100);
    store.undoAnnotation();
    store.setAnnotations([]);
    expect(store.getSnapshot().annotationRedoCount).toBe(0);
  });
});
