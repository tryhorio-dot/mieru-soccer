import type { BoardPiece, Point } from '../board/model';
import type { Alternative, Graded, PassEval, Scene } from './evaluate';
import {
  alternatives,
  evaluatePass,
  evaluateReceive,
  giveCandidates,
  giveWeights,
  grade,
  receiveCandidates,
  reachM,
} from './evaluate';
import type { Quiz, QuizResponse } from './quiz';
import { judgeQuiz, validQuiz } from './quiz';

// 点数で採点する問題（パスを だす・うける）と、その結果。設計は docs/quiz-scoring-design.md。

export function isScored(quiz: Quiz): boolean {
  return quiz.rule.type === 'PASS_GIVE' || quiz.rule.type === 'PASS_RECEIVE';
}

export interface QuizScore {
  from: Point; // パスを出す位置（矢印の始まり）
  answer: Graded;
  alternatives: Alternative[];
  heat: Graded[] | null; // いい ばしょ マップ（パスを うける）
}

const sceneOf = (quiz: Quiz, pieces = quiz.scene.pieces): Scene => ({
  pitch: quiz.scene.pitch,
  pieces,
  homeAttacksRight: quiz.scene.homeAttacksRight,
});
const best = (items: readonly PassEval[]) =>
  Math.max(0, ...items.filter((e) => !e.offside).map((e) => e.score));

// 問題の候補（パスを だす：パスの先／パスを うける：受ける位置）。答えに関係なく決まる。
export function quizCandidates(quiz: Quiz): PassEval[] {
  const { rule } = quiz;
  if (rule.type === 'PASS_GIVE')
    return giveCandidates(sceneOf(quiz), rule.ownerId);
  if (rule.type === 'PASS_RECEIVE')
    return receiveCandidates(
      sceneOf(quiz),
      rule.ownerId,
      rule.playerId,
      reachM(quiz.scene.pitch),
    );
  return [];
}

// 答え（パスの先のタップ、または受ける選手の位置）を採点する。
export function scoreAnswer(
  quiz: Quiz,
  answer: Point,
  candidates: readonly PassEval[] = quizCandidates(quiz),
): QuizScore | null {
  const { rule } = quiz;
  if (!validQuiz(quiz)) return null;
  const owner = quiz.scene.pieces.find(
    (p) => 'ownerId' in rule && p.id === rule.ownerId,
  );
  if (!owner) return null;
  const e =
    rule.type === 'PASS_GIVE'
      ? evaluatePass(sceneOf(quiz), rule.ownerId, answer, giveWeights)
      : rule.type === 'PASS_RECEIVE'
        ? evaluateReceive(sceneOf(quiz), rule.ownerId, rule.playerId, answer)
        : null;
  if (!e) return null;
  const top = Math.max(best(candidates), e.offside ? 0 : e.score);
  return {
    from: { x: owner.x, y: owner.y },
    answer: grade(e, top),
    alternatives: alternatives(candidates).map((a) => ({
      ...a,
      ...grade(a, top),
    })),
    heat:
      rule.type === 'PASS_RECEIVE'
        ? candidates.map((c) => grade(c, top))
        : null,
  };
}

// 答えの評価だけ（ほかの こたえ・マップを作らない軽い版。正解の判定と問題づくりで使う）。
export function rateAnswer(
  quiz: Quiz,
  answer: Point,
  candidates: readonly PassEval[] = quizCandidates(quiz),
): Graded | null {
  const { rule } = quiz;
  const e =
    rule.type === 'PASS_GIVE'
      ? evaluatePass(sceneOf(quiz), rule.ownerId, answer, giveWeights)
      : rule.type === 'PASS_RECEIVE'
        ? evaluateReceive(sceneOf(quiz), rule.ownerId, rule.playerId, answer)
        : null;
  if (!e) return null;
  return grade(e, Math.max(best(candidates), e.offside ? 0 : e.score));
}

// 画面から受け取った答えを、採点する位置にする。
export function answerPoint(
  quiz: Quiz,
  pieces: readonly BoardPiece[],
  response: QuizResponse,
): Point | null {
  const { rule } = quiz;
  if (rule.type === 'PASS_GIVE') return response.point ?? null;
  if (rule.type === 'PASS_RECEIVE') {
    const p = pieces.find((q) => q.id === rule.playerId);
    return p ? { x: p.x, y: p.y } : null;
  }
  return null;
}

// 正解かどうか：点数の問題は ◎、それ以外はこれまでの判定。
export function isCorrect(
  quiz: Quiz,
  pieces: readonly BoardPiece[],
  response: QuizResponse = {},
): boolean {
  if (!isScored(quiz)) return judgeQuiz(quiz, pieces, response);
  const p = answerPoint(quiz, pieces, response);
  return !!p && rateAnswer(quiz, p)?.rating === 'GREAT';
}
