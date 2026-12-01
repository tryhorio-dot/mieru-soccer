import { describe, expect, it } from 'vitest';
import { sampleQuizzes } from '../../src/data/quiz-samples';
import {
  judgeQuiz,
  movableIds,
  quizBoard,
  quizScene,
  validQuiz,
} from '../../src/domain/quiz/quiz';
import type { Quiz } from '../../src/domain/quiz/quiz';
import { BoardStore } from '../../src/board/store';
import { boardContent, exportBoard } from '../../src/domain/workspace/document';
import type { BoardDocument } from '../../src/domain/workspace/document';
import { parseBoards, readBoard } from '../../src/domain/workspace/schema';
const [pass, offside, block, space] = sampleQuizzes;
const moved = (q: Quiz, id: string, x: number, y: number) =>
  q.scene.pieces.map((p) => (p.id === id ? { ...p, x, y } : p));
function document(): BoardDocument {
  const store = new BoardStore();
  store.setQuizzes(sampleQuizzes);
  return {
    schemaVersion: 1,
    kind: 'mieru-soccer-board',
    id: 'q',
    name: '問題',
    createdAt: 1,
    updatedAt: 1,
    content: boardContent(store.getSnapshot()),
  };
}
describe('クイズ', () => {
  it('サンプル4種類が有効で、動かせる選手だけを指定する', () => {
    expect(sampleQuizzes.every(validQuiz)).toBe(true);
    expect(movableIds(pass)).toEqual(['home-2']);
    expect(movableIds(offside)).toEqual([]);
  });
  it('パスは赤・黄では不正解で、複数の緑になる位置を認める', () => {
    expect(judgeQuiz(pass, pass.scene.pieces)).toBe(false);
    expect(judgeQuiz(pass, moved(pass, 'home-2', 30, 30))).toBe(false);
    expect(judgeQuiz(pass, moved(pass, 'home-2', 20, 5))).toBe(true);
    expect(judgeQuiz(pass, moved(pass, 'home-2', 15, 45))).toBe(true);
    expect(judgeQuiz(pass, moved(pass, 'home-2', 68, 50))).toBe(false);
    expect(judgeQuiz(pass, moved(pass, 'home-2', -1, 5))).toBe(false);
    expect(judgeQuiz(pass, moved(pass, 'home-2', 10, 25))).toBe(false);
  });
  it('相手のパスを赤にする。黄色やベンチへの移動では正解にならない', () => {
    expect(judgeQuiz(block, block.scene.pieces)).toBe(false);
    expect(judgeQuiz(block, moved(block, 'away-1', 20, 25))).toBe(true);
    expect(judgeQuiz(block, moved(block, 'away-1', 20, 28))).toBe(false);
    expect(judgeQuiz(block, moved(block, 'away-1', -2, 25))).toBe(false);
  });
  it('オフサイドは指定選手・同じライン・ボール・攻撃方向を既存の計算で判定する', () => {
    expect(judgeQuiz(offside, offside.scene.pieces, { offside: true })).toBe(
      true,
    );
    expect(judgeQuiz(offside, offside.scene.pieces, { offside: false })).toBe(
      false,
    );
    expect(judgeQuiz(offside, offside.scene.pieces)).toBe(false);
    const level = {
      ...offside,
      scene: { ...offside.scene, pieces: moved(offside, 'home-2', 50, 25) },
    };
    expect(judgeQuiz(level, level.scene.pieces, { offside: false })).toBe(true);
    const aheadBall = {
      ...offside,
      scene: { ...offside.scene, pieces: moved(offside, 'ball', 61, 25) },
    };
    expect(
      judgeQuiz(aheadBall, aheadBall.scene.pieces, { offside: false }),
    ).toBe(true);
    const flipped = {
      ...offside,
      scene: {
        ...offside.scene,
        homeAttacksRight: false,
        pieces: offside.scene.pieces.map((p) => ({
          ...p,
          x: offside.scene.pitch.lengthM - p.x,
        })),
      },
    };
    expect(judgeQuiz(flipped, flipped.scene.pieces, { offside: true })).toBe(
      true,
    );
  });
  it('空きスペースは自陣地かつ相手から設定距離以上。境界・相手陣地・範囲外は拒否する', () => {
    expect(
      judgeQuiz(space, space.scene.pieces, { point: { x: 5, y: 5 } }),
    ).toBe(true);
    expect(
      judgeQuiz(space, space.scene.pieces, { point: { x: 20, y: 25 } }),
    ).toBe(false);
    expect(
      judgeQuiz(space, space.scene.pieces, { point: { x: 15, y: 25 } }),
    ).toBe(false);
    expect(
      judgeQuiz(space, space.scene.pieces, { point: { x: -1, y: 5 } }),
    ).toBe(false);
    const stricter: Quiz = {
      ...space,
      rule: { type: 'FIND_SPACE', teamId: 'HOME', minDistanceM: 100 },
    };
    expect(
      judgeQuiz(stricter, stricter.scene.pieces, { point: { x: 5, y: 5 } }),
    ).toBe(false);
  });
  it('固定コマの変更を無視し、解答で元のデータを変えない', () => {
    const before = JSON.stringify(pass);
    expect(judgeQuiz(pass, moved(pass, 'away-1', -5, 25))).toBe(false);
    expect(judgeQuiz(pass, moved(pass, 'home-2', NaN, 25))).toBe(false);
    expect(JSON.stringify(pass)).toBe(before);
    const base = new BoardStore().getSnapshot();
    const scene = quizScene(base);
    expect(scene.pieces).not.toBe(base.pieces);
    expect(
      quizBoard(base, offside, offside.scene.pieces, false).overlays
        .offsideLine,
    ).toBe(false);
    expect(
      quizBoard(base, offside, offside.scene.pieces, true).overlays.offsideLine,
    ).toBe(true);
    expect(
      quizBoard(base, space, space.scene.pieces, true).overlays.territory,
    ).toBe(true);
  });
  it('作成・削除はUndoでき、場面はボード編集から独立して保存される', () => {
    const store = new BoardStore();
    store.setQuizzes([pass]);
    store.move('home-2', { x: 1, y: 1 });
    expect(store.getSnapshot().quizzes[0]).toEqual(pass);
    store.setQuizzes([]);
    store.undoAnnotation();
    expect(store.getSnapshot().quizzes).toEqual([pass]);
  });
  it('共有・バックアップで問題を往復し、旧作品には空配列を補う', () => {
    const doc = document();
    expect(parseBoards(JSON.stringify(doc))).toEqual([doc]);
    const legacy = JSON.parse(JSON.stringify(doc)) as {
      content: Record<string, unknown>;
    };
    delete legacy.content.quizzes;
    expect(readBoard(legacy)?.content.quizzes).toEqual([]);
    expect(
      readBoard({ ...doc, content: { ...doc.content, quizzes: [pass, pass] } }),
    ).toBeNull();
    const invalid = {
      ...pass,
      rule: { type: 'PASS_RECEIVE', ownerId: 'missing', playerId: 'home-2' },
    };
    expect(
      readBoard({ ...doc, content: { ...doc.content, quizzes: [invalid] } }),
    ).toBeNull();
  });
  it('NaN・未知の条件・過剰な文字列・外部色指定などを共有ファイルから受け付けない', () => {
    for (const q of [
      {
        ...space,
        rule: { type: 'FIND_SPACE', teamId: 'HOME', minDistanceM: NaN },
      },
      { ...space, rule: { type: 'UNKNOWN' } },
      { ...space, question: 'あ'.repeat(201) },
      {
        ...space,
        scene: {
          ...space.scene,
          appearance: {
            ...space.scene.appearance,
            homeColor: 'url(https://example.com)',
          },
        },
      },
    ]) {
      const doc = document();
      expect(
        readBoard({ ...doc, content: { ...doc.content, quizzes: [q] } }),
      ).toBeNull();
    }
  });
  it('書き出し時の名前削除は問題内の選手にも適用する', () => {
    const doc = document();
    doc.content.quizzes = [
      {
        ...pass,
        scene: {
          ...pass.scene,
          pieces: pass.scene.pieces.map((p) => ({ ...p, meName: 'サンプル' })),
        },
      },
    ];
    expect(
      exportBoard(doc, true).content.quizzes[0].scene.pieces.every(
        (p) => p.meName === undefined,
      ),
    ).toBe(true);
    expect(doc.content.quizzes[0].scene.pieces[0].meName).toBe('サンプル');
  });
});
