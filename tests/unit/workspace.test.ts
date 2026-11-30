import { presets } from '../../src/data/board';
import { describe, it, expect } from 'vitest';
import { BoardStore } from '../../src/board/store';
import {
  boardContent,
  boardSnapshot,
  portableBoard,
} from '../../src/domain/workspace/document';
import type { BoardDocument } from '../../src/domain/workspace/document';
import {
  readBoard,
  parseBoards,
  backupOf,
} from '../../src/domain/workspace/schema';
import { contrastText } from '../../src/domain/board/appearance';
const document = (): BoardDocument => ({
  schemaVersion: 1,
  kind: 'mieru-soccer-board',
  id: 'test',
  name: 'テスト作品',
  createdAt: 1,
  updatedAt: 2,
  content: boardContent(new BoardStore().getSnapshot()),
});
describe('作品ファイル', () => {
  it('コマ・描画・表示・設定を往復し、外観を省略したv1も読める', () => {
    const doc = document();
    doc.content.annotations = [
      {
        id: 'a',
        type: 'text',
        pos: { x: 1, y: 2 },
        text: 'テスト',
        size: 'M',
        color: '#ffffff',
        widthM: 0.3,
      },
    ];
    expect(parseBoards(JSON.stringify(doc))).toEqual([doc]);
    expect(boardSnapshot(readBoard(doc)!.content).appearance).toEqual(
      doc.content.appearance,
    );
    const legacy = JSON.parse(JSON.stringify(doc)) as Record<
      string,
      Record<string, unknown>
    >;
    delete legacy.content.appearance;
    expect(readBoard(legacy)?.content.appearance.size).toBe('M');
  });
  it('バックアップは全件を検査し、一件でも壊れていれば拒否する', () => {
    const backup = backupOf([document(), { ...document(), id: 'two' }]);
    expect(parseBoards(JSON.stringify(backup))).toHaveLength(2);
    backup.boards[1].content.counts.HOME = 99;
    expect(parseBoards(JSON.stringify(backup))).toBeNull();
  });
  it('未知の版・重複ID・NaN・任意のURLやスクリプト色を拒否する', () => {
    expect(readBoard({ ...document(), schemaVersion: 2 })).toBeNull();
    const doc = document();
    doc.content.pieces = [...doc.content.pieces, doc.content.pieces[0]];
    expect(readBoard(doc)).toBeNull();
    const invalid = document();
    invalid.content.pitch.lengthM = NaN;
    expect(readBoard(invalid)).toBeNull();
    const color = document();
    color.content.appearance.homeColor = 'url(https://example.com)';
    expect(readBoard(color)).toBeNull();
    expect(parseBoards('{')).toBeNull();
    expect(parseBoards('{"__proto__":{"x":true}}')).toBeNull();
  });
});
describe('全操作の履歴', () => {
  it('移動・オフサイド・人数・外観を順番に戻し、やり直せる', () => {
    const store = new BoardStore();
    const original = boardContent(store.getSnapshot());
    store.move('home-2', { x: 10, y: 12 });
    store.setOverlays({ offsideLine: true });
    store.setCount('HOME', 11);
    store.setAppearance({ size: 'L' });
    for (let i = 0; i < 4; i++) store.undoAnnotation();
    expect(boardContent(store.getSnapshot())).toEqual(original);
    for (let i = 0; i < 4; i++) store.undoAnnotation(true);
    expect(store.getSnapshot().appearance.size).toBe('L');
    expect(store.getSnapshot().counts.HOME).toBe(11);
    store.undoAnnotation();
    store.move('ball', { x: 40, y: 20 });
    expect(store.getSnapshot().annotationRedoCount).toBe(0);
  });
  it('選択は履歴にせず100回を保持し、別作品では履歴を分ける', () => {
    const store = new BoardStore();
    for (let i = 0; i < 120; i++) store.move('ball', { x: i / 10, y: 20 });
    store.select('home-2');
    expect(store.getSnapshot().annotationUndoCount).toBe(100);
    store.replace(boardSnapshot(document().content));
    expect(store.getSnapshot().annotationUndoCount).toBe(0);
  });
  it('色に応じて読みやすい白黒の文字を選ぶ', () => {
    expect(contrastText('#ffffff')).toBe('#000000');
    expect(contrastText('#000000')).toBe('#ffffff');
    expect(contrastText('#f6c849')).toBe('#000000');
  });
});

it('共有作品には参照中の保存配置だけを入れ、バックアップは全配置を残す', () => {
  const doc = document();
  doc.content.savedFormations = [
    { ...presets[0], id: 'user-ref', name: '参照中', formatId: 'F8' },
    { ...presets[0], id: 'user-other', name: '別の配置', formatId: 'F8' },
  ];
  doc.content.formationIds.HOME = 'user-ref';
  expect(portableBoard(doc).content.savedFormations.map((f) => f.id)).toEqual([
    'user-ref',
  ]);
  expect(backupOf([doc]).boards[0].content.savedFormations).toHaveLength(2);
});
