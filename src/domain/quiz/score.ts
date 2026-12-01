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
import type { DefendEval, DefendModel } from './defend';
import {
  defendAlternatives,
  defendCandidates,
  defendModel,
  evaluateDefend,
} from './defend';
import type { Quiz, QuizResponse } from './quiz';
import { judgeQuiz, validQuiz } from './quiz';

// 点数で採点する問題（パスを だす・うける、まもる）と、その結果。設計は docs/quiz-scoring-design.md。

export function isScored(quiz: Quiz): boolean {
  return (
    quiz.rule.type === 'PASS_GIVE' ||
    quiz.rule.type === 'PASS_RECEIVE' ||
    quiz.rule.type === 'DEFEND'
  );
}

export type Candidate = PassEval | DefendEval;
export type AnyGraded = Graded | Graded<DefendEval>;
export type AnyAlternative = Alternative | Alternative<DefendEval>;
export const isDefendEval = (e: Candidate): e is DefendEval => 'cut' in e;

export interface QuizScore {
  from: Point; // 矢印の始まり（パスを出す位置、または守る選手の はじめの位置）
  answer: AnyGraded;
  alternatives: AnyAlternative[];
  heat: AnyGraded[] | null; // いい ばしょ マップ（パスを うける・まもる）
}

const sceneOf = (quiz: Quiz, pieces = quiz.scene.pieces): Scene => ({
  pitch: quiz.scene.pitch,
  pieces,
  homeAttacksRight: quiz.scene.homeAttacksRight,
});
const best = (items: readonly Candidate[]) =>
  Math.max(0, ...items.filter((e) => !e.offside).map((e) => e.score));

// まもるの計算の元は、同じ問題では何度も使うので覚えておく（答えを動かすたびに作り直さない）。
const models = new WeakMap<Quiz, DefendModel | null>();
function modelOf(quiz: Quiz): DefendModel | null {
  const { rule } = quiz;
  if (rule.type !== 'DEFEND') return null;
  if (!models.has(quiz))
    models.set(quiz, defendModel(sceneOf(quiz), rule.ownerId, rule.playerId));
  return models.get(quiz) ?? null;
}

// 問題の候補（パスを だす：パスの先／パスを うける・まもる：動く先）。答えに関係なく決まる。
// 同じ問題では何度も使う（正解の判定・問題づくり）ので覚えておく。
const candidateCache = new WeakMap<Quiz, Candidate[]>();
export function quizCandidates(quiz: Quiz): Candidate[] {
  let c = candidateCache.get(quiz);
  if (!c) {
    c = computeCandidates(quiz);
    candidateCache.set(quiz, c);
  }
  return c;
}
function computeCandidates(quiz: Quiz): Candidate[] {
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
  if (rule.type === 'DEFEND') {
    const m = modelOf(quiz);
    return m
      ? defendCandidates(
          m,
          quiz.scene.pieces,
          quiz.scene.pitch,
          rule.playerId,
          reachM(quiz.scene.pitch),
        )
      : [];
  }
  return [];
}

// 答え1つの評価（まだ点数にしていない）。
function evaluate(quiz: Quiz, answer: Point): Candidate | null {
  const { rule } = quiz;
  if (rule.type === 'PASS_GIVE')
    return evaluatePass(sceneOf(quiz), rule.ownerId, answer, giveWeights);
  if (rule.type === 'PASS_RECEIVE')
    return evaluateReceive(sceneOf(quiz), rule.ownerId, rule.playerId, answer);
  if (rule.type === 'DEFEND') {
    const m = modelOf(quiz);
    return m ? evaluateDefend(m, answer) : null;
  }
  return null;
}

// 答え（パスの先のタップ、または動かした選手の位置）を採点する。
export function scoreAnswer(
  quiz: Quiz,
  answer: Point,
  candidates: readonly Candidate[] = quizCandidates(quiz),
): QuizScore | null {
  const { rule } = quiz;
  if (!validQuiz(quiz)) return null;
  const fromId =
    rule.type === 'DEFEND'
      ? rule.playerId
      : 'ownerId' in rule
        ? rule.ownerId
        : null;
  const from = quiz.scene.pieces.find((p) => p.id === fromId);
  if (!from) return null;
  const e = evaluate(quiz, answer);
  if (!e) return null;
  const top = Math.max(best(candidates), e.offside ? 0 : e.score);
  const owner =
    'ownerId' in rule
      ? quiz.scene.pieces.find((p) => p.id === rule.ownerId)
      : undefined;
  const alts: AnyAlternative[] =
    rule.type === 'DEFEND'
      ? owner
        ? defendAlternatives(candidates.filter(isDefendEval), owner)
        : []
      : alternatives(candidates.filter((c): c is PassEval => !isDefendEval(c)));
  return {
    from: { x: from.x, y: from.y },
    answer: grade<Candidate>(e, top) as AnyGraded,
    alternatives: alts.map(
      (a) => ({ ...a, ...grade<Candidate>(a, top) }) as AnyAlternative,
    ),
    heat:
      rule.type === 'PASS_RECEIVE' || rule.type === 'DEFEND'
        ? candidates.map((c) => grade<Candidate>(c, top) as AnyGraded)
        : null,
  };
}

// 答えの評価だけ（ほかの こたえ・マップを作らない軽い版。正解の判定と問題づくりで使う）。
export function rateAnswer(
  quiz: Quiz,
  answer: Point,
  candidates: readonly Candidate[] = quizCandidates(quiz),
): AnyGraded | null {
  const e = evaluate(quiz, answer);
  if (!e) return null;
  return grade<Candidate>(
    e,
    Math.max(best(candidates), e.offside ? 0 : e.score),
  ) as AnyGraded;
}

// 画面から受け取った答えを、採点する位置にする。
export function answerPoint(
  quiz: Quiz,
  pieces: readonly BoardPiece[],
  response: QuizResponse,
): Point | null {
  const { rule } = quiz;
  if (rule.type === 'PASS_GIVE') return response.point ?? null;
  if (rule.type === 'PASS_RECEIVE' || rule.type === 'DEFEND') {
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
