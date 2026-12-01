import { describe, it, expect } from 'vitest';
import {
  passStatus,
  passLanes,
  passDefaults,
  ballOwner,
  setPieceCircle,
} from '../../src/domain/board/pass-lanes';
import { formats } from '../../src/data/board';
import { BoardStore } from '../../src/board/store';
import { boardContent, exportBoard } from '../../src/domain/workspace/document';
import type { BoardDocument } from '../../src/domain/workspace/document';
import { readBoard } from '../../src/domain/workspace/schema';
import type { BoardPiece } from '../../src/domain/board/model';
const player = (
  id: string,
  x: number,
  y: number,
  teamId: 'HOME' | 'AWAY' = 'HOME',
): BoardPiece => ({ id, kind: 'PLAYER', label: id, x, y, teamId });
const ball: BoardPiece = { id: 'ball', kind: 'BALL', label: '', x: 10, y: 10 };
describe('パスコースの判定', () => {
  it('仕様10の4ケースと境界を満たし、線分の延長上は除外する', () => {
    const start = { x: 0, y: 0 },
      end = { x: 10, y: 0 };
    expect(passStatus(start, end, [], 1.5)).toBe('OPEN');
    expect(passStatus(start, end, [{ x: 5, y: 1 }], 1.5)).toBe('BLOCKED');
    expect(passStatus(start, end, [{ x: 5, y: 2.5 }], 1.5)).toBe('RISK');
    expect(
      passStatus(
        start,
        end,
        [
          { x: 12, y: 0 },
          { x: -2, y: 0 },
        ],
        1.5,
      ),
    ).toBe('OPEN');
    expect(passStatus(start, end, [{ x: 5, y: 1.5 }], 1.5)).toBe('BLOCKED');
    expect(passStatus(start, end, [{ x: 5, y: 3 }], 1.5)).toBe('RISK');
    expect(passStatus(start, end, [{ x: 5, y: 3.01 }], 1.5)).toBe('OPEN');
  });
  it('持ち主は1.5m以内の最寄りを選び、場外選手と場外ボールを自動選択しない', () => {
    const pieces = [
      ball,
      player('near', 11, 10),
      player('far', 12, 10),
      player('outside', -1, 10),
    ];
    expect(ballOwner(pieces, formats.F8, null)?.id).toBe('near');
    expect(
      ballOwner([ball, player('edge', 11.5, 10)], formats.F8, null)?.id,
    ).toBe('edge');
    expect(
      ballOwner([ball, player('far', 12, 10)], formats.F8, null),
    ).toBeUndefined();
    expect(ballOwner(pieces, formats.F8, 'far')?.id).toBe('far');
    expect(ballOwner(pieces, formats.F8, 'outside')).toBeUndefined();
    expect(
      ballOwner([{ ...ball, x: -1 }, player('near', 0, 10)], formats.F8, null),
    ).toBeUndefined();
  });
  it('距離補正・遠距離の除外・場外相手の除外を反映し、相手側の持ち主にも対応する', () => {
    const pieces = [
      ball,
      player('owner', 10, 10),
      player('friend', 20, 10),
      player('far', 40, 10),
      player('blocker', 15, 12, 'AWAY'),
      player('bench', 15, -1, 'AWAY'),
    ];
    const lanes = passLanes(pieces, formats.F8, passDefaults);
    expect(lanes).toHaveLength(1);
    expect(lanes[0].widthM).toBe(2);
    expect(lanes[0].status).toBe('BLOCKED');
    expect(
      passLanes(pieces, formats.F8, { ...passDefaults, laneGrowth: 0 })[0]
        .status,
    ).toBe('RISK');
    expect(
      passLanes(
        [ball, player('a', 10, 10, 'AWAY'), player('b', 15, 10, 'AWAY')],
        formats.F8,
        passDefaults,
      ),
    ).toHaveLength(1);
    expect(passLanes([player('a', 20, 10)], formats.F8, passDefaults)).toEqual(
      [],
    );
  });
});
describe('距離・目印・吹き出しの保存と書き出し', () => {
  it('人数制定義の距離を使い、ボールを中心に円を作る', () => {
    expect(setPieceCircle([ball], formats.F8)).toEqual({
      x: 10,
      y: 10,
      radiusM: 7,
    });
    expect(setPieceCircle([ball], formats.F11)?.radiusM).toBe(9.15);
    expect(setPieceCircle([], formats.F8)).toBeNull();
    expect(
      setPieceCircle([ball], { ...formats.F5S, freeKickDistanceM: undefined }),
    ).toBeNull();
  });
  it('目印と吹き出しは場面ごとに保存し、編集を取り消せる', () => {
    const store = new BoardStore();
    store.duplicateStep();
    store.setPieceInfo('home-2', {
      isMe: true,
      meName: 'テスト',
      bubble: { text: 'ヘイ！' },
    });
    expect(
      store.getSnapshot().steps[0].pieces.find((p) => p.id === 'home-2')?.isMe,
    ).toBeUndefined();
    const document: BoardDocument = {
      schemaVersion: 1,
      kind: 'mieru-soccer-board',
      id: 'test',
      name: 'テスト作品',
      createdAt: 1,
      updatedAt: 1,
      content: boardContent(store.getSnapshot()),
    };
    expect(readBoard(document)).toEqual(document);
    const exported = exportBoard(document, true);
    expect(
      exported.content.pieces.find((p) => p.id === 'home-2'),
    ).not.toHaveProperty('meName');
    expect(
      exported.content.steps[1].pieces.find((p) => p.id === 'home-2'),
    ).toMatchObject({ isMe: true, bubble: { text: 'ヘイ！' } });
    expect(document.content.pieces.find((p) => p.id === 'home-2')?.meName).toBe(
      'テスト',
    );
    expect(exportBoard(document, false)).toBe(document);
    store.undoAnnotation();
    expect(
      store.getSnapshot().pieces.find((p) => p.id === 'home-2')?.isMe,
    ).toBeUndefined();
  });
  it('M6以前の表示設定と距離は移行し、不正な距離と吹き出しを拒否する', () => {
    const store = new BoardStore();
    const document: BoardDocument = {
      schemaVersion: 1,
      kind: 'mieru-soccer-board',
      id: 'test',
      name: 'テスト作品',
      createdAt: 1,
      updatedAt: 1,
      content: boardContent(store.getSnapshot()),
    };
    const legacy = JSON.parse(JSON.stringify(document)) as {
      content: {
        pitch: Record<string, unknown>;
        overlays: Record<string, unknown>;
      };
    };
    delete legacy.content.pitch.freeKickDistanceM;
    for (const key of [
      'passLanes',
      'laneWidthM',
      'laneGrowth',
      'maxPassM',
      'ownerId',
      'setPieceDistance',
    ])
      delete legacy.content.overlays[key];
    expect(readBoard(legacy)?.content.pitch.freeKickDistanceM).toBe(7);
    expect(readBoard(legacy)?.content.overlays.passLanes).toBe(false);
    document.content.pitch = {
      ...document.content.pitch,
      freeKickDistanceM: -1,
    };
    expect(readBoard(document)).toBeNull();
  });
});

it('手動の持ち主が場外か人数変更で不在になったら自動へ戻す', () => {
  const store = new BoardStore();
  store.setOverlays({ ownerId: 'home-8' });
  store.move('home-8', { x: -2, y: 20 });
  expect(store.getSnapshot().overlays.ownerId).toBeNull();
  store.undoAnnotation();
  store.setCount('HOME', 5);
  expect(store.getSnapshot().overlays.ownerId).toBeNull();
});
