import { describe, expect, it } from 'vitest';
import type { BoardPiece } from '../../src/domain/board/model';
import { quizSetup } from '../../src/data/quiz-setup';
import {
  defendAlternatives,
  defendCandidates,
  defendModel,
  defendReasons,
  evaluateDefend,
} from '../../src/domain/quiz/defend';
import { reachM } from '../../src/domain/quiz/evaluate';
import { generateQuiz } from '../../src/domain/quiz/generate';
import { quizTeams } from '../../src/domain/quiz/quiz';
import { scoreAnswer } from '../../src/domain/quiz/score';
import { quizText } from '../../src/i18n/quiz-ja';

const pitch = quizSetup('F8').pitch; // 68 × 50、あおは右へ攻める
const player = (
  id: string,
  teamId: 'HOME' | 'AWAY',
  x: number,
  y: number,
): BoardPiece => ({ id, kind: 'PLAYER', teamId, label: id, x, y });
const scene = (pieces: BoardPiece[]) => ({
  pitch,
  homeAttacksRight: true,
  pieces: [
    player('gk', 'AWAY', 66, 25),
    player('hgk', 'HOME', 2, 25),
    ...pieces,
    { id: 'ball', kind: 'BALL', label: '', x: 26, y: 26 } as BoardPiece,
  ],
});

describe('まもるの採点', () => {
  // a がボールを持ち、前の b へのパスが こわい。d は横にいて、パスの線に入れる。
  const lane = scene([
    player('a', 'HOME', 25, 25),
    player('b', 'HOME', 42, 25),
    player('c', 'HOME', 25, 42),
    player('d', 'AWAY', 33, 36),
    player('e', 'AWAY', 50, 8),
  ]);
  it('こわい パスの線に入ると、はなれるより点が高く、パスを けせる', () => {
    const m = defendModel(lane, 'a', 'd')!;
    const into = evaluateDefend(m, { x: 33, y: 26 });
    const away = evaluateDefend(m, { x: 33, y: 44 });
    expect(into.score).toBeGreaterThan(away.score + 0.1);
    expect(into.cut).toBeGreaterThan(away.cut);
    expect(defendReasons(into).strengths).toContain('CUT');
  });
  it('動かないと点は 0（こわさが下がらない）', () => {
    const m = defendModel(lane, 'a', 'd')!;
    expect(evaluateDefend(m, m.start).score).toBe(0);
  });
  it('遠くへ動くほど、はやさ が下がる', () => {
    const m = defendModel(lane, 'a', 'd')!;
    expect(evaluateDefend(m, { x: 33, y: 34 }).quick).toBe(1);
    // 10m：反応 0.4 秒をこえた 1.6 秒 × 0.22
    expect(evaluateDefend(m, { x: 33, y: 26 }).quick).toBeCloseTo(0.648);
  });
  it('マークしている相手を はなすと、うしろ が下がる', () => {
    // d は、前に いる b の すぐ そばで守っている。ボールに よると b が あく。
    const mark = scene([
      player('a', 'HOME', 25, 25),
      player('b', 'HOME', 45, 30),
      player('c', 'HOME', 25, 42),
      player('d', 'AWAY', 47, 30),
      player('e', 'AWAY', 40, 10),
    ]);
    const m = defendModel(mark, 'a', 'd')!;
    const leave = evaluateDefend(m, { x: 38, y: 40 });
    expect(leave.cover).toBeLessThan(0.5);
    expect(defendReasons(leave).weaknesses).toContain('OPENS');
    expect(leave.score).toBe(0);
  });
  it('ほかの こたえ は、性格のちがう場所を 4m 以上はなして選ぶ', () => {
    const m = defendModel(lane, 'a', 'd')!;
    const items = defendCandidates(m, lane.pieces, pitch, 'd', reachM(pitch));
    const alts = defendAlternatives(items, { x: 25, y: 25 });
    expect(alts.length).toBeGreaterThanOrEqual(2);
    expect(new Set(alts.map((a) => a.kind)).size).toBe(alts.length);
    // いちばん良い場所は必ず入り、100点になる。
    expect(alts.find((a) => a.kind === 'BALANCE')?.points).toBe(100);
    for (const [i, a] of alts.entries())
      for (const b of alts.slice(i + 1))
        expect(
          Math.hypot(a.to.x - b.to.x, a.to.y - b.to.y),
        ).toBeGreaterThanOrEqual(4);
    expect(Math.max(...alts.map((a) => a.points))).toBeLessThanOrEqual(100);
  });
  it('作った問題：子どもは あかチームで守り、結果に いい ばしょ マップ がある', () => {
    for (const id of ['F5S', 'F8', 'F11'] as const)
      for (let seed = 1; seed <= 5; seed++) {
        const quiz = generateQuiz('DEFEND', quizSetup(id), seed, quizText)!;
        expect(quiz.rule.type).toBe('DEFEND');
        expect(quizTeams(quiz)).toEqual({
          you: 'AWAY',
          role: 'DEFEND',
          attacking: 'HOME',
        });
        const mover = quiz.scene.pieces.find(
          (p) => quiz.rule.type === 'DEFEND' && p.id === quiz.rule.playerId,
        )!;
        const result = scoreAnswer(quiz, mover)!;
        expect(result.answer.rating).toBe('TRY');
        expect(result.heat?.length).toBeGreaterThan(20);
        // 矢印は、守る選手の はじめの位置から出す。
        expect(result.from).toEqual({ x: mover.x, y: mover.y });
      }
  });
});
