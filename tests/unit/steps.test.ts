import type { BoardContent } from '../../src/domain/workspace/document';
import { BoardStore } from '../../src/board/store';
import { readBoard } from '../../src/domain/workspace/schema';
import { boardContent } from '../../src/domain/workspace/document';
import { describe, it, expect } from 'vitest';
import {
  attachedAnnotations,
  interpolatePieces,
  nearestPiece,
} from '../../src/domain/board/steps';
import type { Annotation } from '../../src/domain/board/annotations';
import type { BoardPiece } from '../../src/domain/board/model';
const player: BoardPiece = { id: 'p', kind: 'PLAYER', label: '2', x: 2, y: 4 };
describe('ステップの補間と吸着', () => {
  it('並び順ではなくIDで同じコマを結び、両端と途中の座標を求める', () => {
    const ball: BoardPiece = {
      id: 'ball',
      kind: 'BALL',
      label: '',
      x: 0,
      y: 1,
    };
    const from = [player, ball],
      to = [
        { ...ball, x: 20 },
        { ...player, x: 10, y: 12 },
      ];
    expect(interpolatePieces(from, to, 0)).toEqual(from);
    expect(
      interpolatePieces(from, to, 0.5).map(({ x, y }) => ({ x, y })),
    ).toEqual([
      { x: 6, y: 8 },
      { x: 10, y: 1 },
    ]);
    expect(interpolatePieces(from, to, 2)[0].x).toBe(10);
    expect(from[0].x).toBe(2);
  });
  it('追加・削除されたコマは終端まで突然入れ替えず、存在するIDだけを補間する', () => {
    expect(interpolatePieces([player], [], 0.5)).toEqual([player]);
  });
  it('吸着した矢印の始点だけをコマへ追従させ、欠けた参照は変更しない', () => {
    const arrow: Annotation = {
      id: 'a',
      type: 'arrow',
      color: '#ffffff',
      widthM: 0.3,
      start: { x: 0, y: 0 },
      end: { x: 20, y: 20 },
      style: 'pass',
      attachedPieceId: 'p',
    };
    expect(attachedAnnotations([arrow], [player])[0]).toEqual({
      ...arrow,
      start: { x: 2, y: 4 },
    });
    expect(attachedAnnotations([arrow], [])[0]).toBe(arrow);
    expect(arrow.start.x).toBe(0);
  });
  it('近いコマだけを吸着先に選び、範囲外には吸着しない', () => {
    expect(nearestPiece({ x: 2, y: 5 }, [player], 2)?.id).toBe('p');
    expect(nearestPiece({ x: 9, y: 9 }, [player], 2)).toBeUndefined();
  });
});

describe('ステップの編集と保存', () => {
  it('30ステップ以上を作成でき、選択・並べ替え・削除を取り消せる', () => {
    const store = new BoardStore();
    store.move('ball', { x: 10, y: 11 });
    const first = store.getSnapshot().activeStepId;
    store.duplicateStep();
    store.move('ball', { x: 20, y: 21 });
    store.selectStep(first);
    expect(store.getSnapshot().pieces.find((p) => p.id === 'ball')?.x).toBe(10);
    store.reorderStep(1);
    expect(store.getSnapshot().steps[1].id).toBe(first);
    store.undoAnnotation();
    expect(store.getSnapshot().steps[0].id).toBe(first);
    store.removeStep();
    expect(store.getSnapshot().steps).toHaveLength(1);
    store.undoAnnotation();
    expect(store.getSnapshot().steps).toHaveLength(2);
    for (let i = 0; i < 30; i++) store.duplicateStep();
    expect(store.getSnapshot().steps).toHaveLength(32);
  });
  it('全場面の書き込みは他のステップでも見え、吸着はコマの移動と取り消しに追従する', () => {
    const store = new BoardStore();
    const arrow: Annotation = {
      id: 'a',
      type: 'arrow',
      start: { x: 0, y: 0 },
      end: { x: 20, y: 20 },
      color: '#ffffff',
      widthM: 0.3,
      style: 'pass',
      attachedPieceId: 'ball',
    };
    store.setAnnotations([arrow]);
    store.duplicateStep();
    store.shareAnnotation('a', true);
    const second = store.getSnapshot().activeStepId;
    store.selectStep('step-1');
    expect(store.getSnapshot().annotations).toHaveLength(1);
    expect(store.getSnapshot().steps[0].annotations).toHaveLength(0);
    store.move('ball', { x: 10, y: 11 });
    expect(store.getSnapshot().annotations[0]).toMatchObject({
      start: { x: 10, y: 11 },
    });
    store.selectStep(second);
    expect(store.getSnapshot().annotations[0]).toMatchObject({
      start: { x: 34, y: 25 },
    });
    store.shareAnnotation('a', false);
    store.selectStep('step-1');
    expect(store.getSnapshot().annotations).toHaveLength(0);
  });
  it('旧形式を1場面へ移行し、不正なステップと吸着参照は拒否する', () => {
    const store = new BoardStore();
    const board = {
      schemaVersion: 1,
      kind: 'mieru-soccer-board',
      id: 'b',
      name: 'テスト',
      createdAt: 1,
      updatedAt: 1,
      content: boardContent(store.getSnapshot()),
    };
    const legacy = JSON.parse(JSON.stringify(board)) as {
      content: Partial<BoardContent>;
    };
    delete legacy.content.steps;
    delete legacy.content.activeStepId;
    delete legacy.content.sharedAnnotations;
    delete legacy.content.playback;
    expect(readBoard(legacy)?.content.steps).toHaveLength(1);
    expect(
      readBoard({ ...board, content: { ...board.content, steps: [] } }),
    ).toBeNull();
    expect(
      readBoard({
        ...board,
        content: { ...board.content, activeStepId: 'missing' },
      }),
    ).toBeNull();
  });
});

describe('作品全体の設定と場面ごとの配置', () => {
  it('寸法と向きを全場面・共通の書き込みに反映し、取り消せる', () => {
    const store = new BoardStore();
    store.move('ball', { x: 10, y: 15 });
    store.setAnnotations([
      {
        id: 'text',
        type: 'text',
        pos: { x: 10, y: 10 },
        text: 'まもる',
        size: 'M',
        widthM: 0.3,
        color: '#ffffff',
      },
    ]);
    store.shareAnnotation('text', true);
    store.duplicateStep();
    store.move('ball', { x: 20, y: 25 });
    const before = boardContent(store.getSnapshot());
    const pitch = { ...store.getSnapshot().pitch, lengthM: 136, widthM: 100 };
    store.setPitch(pitch);
    expect(
      store
        .getSnapshot()
        .steps.map((step) => step.pieces.find((p) => p.id === 'ball')?.x),
    ).toEqual([20, 40]);
    expect(store.getSnapshot().sharedAnnotations[0]).toMatchObject({
      pos: { x: 20, y: 20 },
    });
    store.flipDirection();
    expect(
      store
        .getSnapshot()
        .steps.map((step) => step.pieces.find((p) => p.id === 'ball')?.x),
    ).toEqual([116, 96]);
    store.undoAnnotation();
    store.undoAnnotation();
    expect(boardContent(store.getSnapshot())).toEqual(before);
  });
  it('フォーメーションの変更は選択した場面だけに反映する', () => {
    const store = new BoardStore(),
      first = store.getSnapshot().steps[0];
    store.duplicateStep();
    const formation = store
      .choices('HOME')
      .find((f) => f.id !== first.formationIds.HOME)!;
    store.setFormation('HOME', formation.id);
    expect(store.getSnapshot().steps[0]).toEqual(first);
    expect(store.getSnapshot().steps[1].formationIds.HOME).toBe(formation.id);
    expect(store.getSnapshot().steps[1].pieces).not.toEqual(first.pieces);
  });
  it('人数・人数制は全場面に反映し、消えたコマから矢印を外して読める作品を保つ', () => {
    const store = new BoardStore();
    store.setAnnotations([
      {
        id: 'arrow',
        type: 'arrow',
        start: { x: 20, y: 20 },
        end: { x: 30, y: 30 },
        attachedPieceId: 'home-8',
        style: 'run',
        color: '#ffffff',
        widthM: 0.3,
      },
    ]);
    store.shareAnnotation('arrow', true);
    store.move('ball', { x: 10, y: 10 });
    store.duplicateStep();
    store.move('ball', { x: 20, y: 10 });
    store.setCount('HOME', 5);
    expect(
      store
        .getSnapshot()
        .steps.every(
          (step) => step.pieces.filter((p) => p.teamId === 'HOME').length === 5,
        ),
    ).toBe(true);
    expect(store.getSnapshot().sharedAnnotations[0]).not.toHaveProperty(
      'attachedPieceId',
    );
    store.reset('F11');
    const s = store.getSnapshot();
    expect(s.steps).toHaveLength(2);
    expect(s.steps.every((step) => step.pieces.length === 23)).toBe(true);
    expect(s.steps[0].pieces.find((p) => p.id === 'ball')!.x).toBeCloseTo(
      (10 * 105) / 68,
    );
    expect(s.steps[1].pieces.find((p) => p.id === 'ball')!.x).toBeCloseTo(
      (20 * 105) / 68,
    );
    expect(
      readBoard({
        schemaVersion: 1,
        kind: 'mieru-soccer-board',
        id: 'test',
        name: 'テスト',
        createdAt: 1,
        updatedAt: 1,
        content: boardContent(s),
      }),
    ).not.toBeNull();
  });
});
