import type { BoardPiece, Point } from '../board/model';
import type {
  Alternative,
  Graded,
  PassEval,
  PassPlan,
  Scene,
} from './evaluate';
import {
  alternatives,
  evaluatePass,
  evaluateReceive,
  giveCandidates,
  giveWeights,
  grade,
  kidPhysics,
  planPass,
  receiveCandidates,
  reachM,
  runCandidates,
  evaluateRun,
} from './evaluate';
import type { DefendEval, DefendModel } from './defend';
import {
  defendAlternatives,
  defendCandidates,
  defendModel,
  evaluateDefend,
  topThreat,
} from './defend';
import type { Motion } from './motion';
import { offsideMotion, passMotion, withMove } from './motion';
import type { Quiz, QuizResponse } from './quiz';
import { judgeQuiz, validQuiz } from './quiz';

// 点数で採点する問題（パスを だす・うける、まもる）と、その結果。設計は docs/quiz-scoring-design.md。
// loft（フワッと）：パスを だす では子どもが選んだ パスの種類（候補には両方を入れる）、
// パスを うける・まもる では「浮き玉も使える」かどうか（はじめは使わない）。

export function isScored(quiz: Quiz): boolean {
  return (
    quiz.rule.type === 'PASS_GIVE' ||
    quiz.rule.type === 'PASS_RECEIVE' ||
    quiz.rule.type === 'DEFEND' ||
    quiz.rule.type === 'RUN_SPACE'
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

// 問題と フワッと の あり・なし ごとに、計算した結果を覚えておく。
function memo<T>(cache: WeakMap<Quiz, Map<boolean, T>>) {
  return (quiz: Quiz, loft: boolean, make: () => T): T => {
    let byLoft = cache.get(quiz);
    if (!byLoft) cache.set(quiz, (byLoft = new Map()));
    if (!byLoft.has(loft)) byLoft.set(loft, make());
    return byLoft.get(loft)!;
  };
}
// まもるの計算の元は、同じ問題では何度も使うので覚えておく（答えを動かすたびに作り直さない）。
const models = memo(new WeakMap<Quiz, Map<boolean, DefendModel | null>>());
function modelOf(quiz: Quiz, loft: boolean): DefendModel | null {
  const { rule } = quiz;
  if (rule.type !== 'DEFEND') return null;
  return models(quiz, loft, () =>
    defendModel(sceneOf(quiz), rule.ownerId, rule.playerId, undefined, loft),
  );
}

// 問題の候補（パスを だす：パスの先／パスを うける・まもる：動く先）。答えに関係なく決まる。
// 同じ問題では何度も使う（正解の判定・問題づくり）ので覚えておく。
const candidateCache = memo(new WeakMap<Quiz, Map<boolean, Candidate[]>>());
export function quizCandidates(quiz: Quiz, loft = false): Candidate[] {
  // パスを だす は、子どもが どちらの パスを選んでも、候補は両方の種類から比べる。
  const key = quiz.rule.type === 'PASS_GIVE' ? true : loft;
  return candidateCache(quiz, key, () => computeCandidates(quiz, key));
}
function computeCandidates(quiz: Quiz, loft: boolean): Candidate[] {
  const { rule } = quiz;
  if (rule.type === 'PASS_GIVE')
    return giveCandidates(sceneOf(quiz), rule.ownerId, undefined, true);
  if (rule.type === 'PASS_RECEIVE')
    return receiveCandidates(
      sceneOf(quiz),
      rule.ownerId,
      rule.playerId,
      reachM(quiz.scene.pitch),
      undefined,
      loft,
    );
  if (rule.type === 'RUN_SPACE')
    return runCandidates(
      sceneOf(quiz),
      rule.ownerId,
      rule.playerId,
      reachM(quiz.scene.pitch),
      undefined,
      loft,
    );
  if (rule.type === 'DEFEND') {
    const m = modelOf(quiz, loft);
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
function evaluate(quiz: Quiz, answer: Point, loft: boolean): Candidate | null {
  const { rule } = quiz;
  if (rule.type === 'PASS_GIVE')
    return evaluatePass(
      sceneOf(quiz),
      rule.ownerId,
      answer,
      giveWeights,
      undefined,
      loft,
    );
  if (rule.type === 'PASS_RECEIVE')
    return evaluateReceive(
      sceneOf(quiz),
      rule.ownerId,
      rule.playerId,
      answer,
      undefined,
      loft,
    );
  if (rule.type === 'RUN_SPACE')
    return evaluateRun(
      sceneOf(quiz),
      rule.ownerId,
      rule.playerId,
      answer,
      undefined,
      loft,
    );
  if (rule.type === 'DEFEND') {
    const m = modelOf(quiz, loft);
    return m ? evaluateDefend(m, answer) : null;
  }
  return null;
}

// 答え（パスの先のタップ、または動かした選手の位置）を採点する。
export function scoreAnswer(
  quiz: Quiz,
  answer: Point,
  loft = false,
): QuizScore | null {
  const { rule } = quiz;
  const candidates = quizCandidates(quiz, loft);
  if (!validQuiz(quiz)) return null;
  const fromId =
    rule.type === 'DEFEND'
      ? rule.playerId
      : 'ownerId' in rule
        ? rule.ownerId
        : null;
  const from = quiz.scene.pieces.find((p) => p.id === fromId);
  if (!from) return null;
  const e = evaluate(quiz, answer, loft);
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
      rule.type === 'PASS_RECEIVE' ||
      rule.type === 'DEFEND' ||
      rule.type === 'RUN_SPACE'
        ? candidates.map((c) => grade<Candidate>(c, top) as AnyGraded)
        : null,
  };
}

// 答えの評価だけ（ほかの こたえ・マップを作らない軽い版。正解の判定と問題づくりで使う）。
export function rateAnswer(
  quiz: Quiz,
  answer: Point,
  candidates?: readonly Candidate[],
  loft = false,
): AnyGraded | null {
  const e = evaluate(quiz, answer, loft);
  if (!e) return null;
  return grade<Candidate>(
    e,
    Math.max(
      best(candidates ?? quizCandidates(quiz, loft)),
      e.offside ? 0 : e.score,
    ),
  ) as AnyGraded;
}

// 画面から受け取った答えを、採点する位置にする。
export function answerPoint(
  quiz: Quiz,
  pieces: readonly BoardPiece[],
  response: QuizResponse,
): Point | null {
  const { rule } = quiz;
  if (rule.type === 'PASS_GIVE' || rule.type === 'RUN_SPACE')
    return response.point ?? null;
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
  const loft = !!response.loft;
  return !!p && rateAnswer(quiz, p, undefined, loft)?.rating === 'GREAT';
}

// 答え（またはほかの こたえ）のあとの動き。パスを だす・うける は そのパス、
// まもる は 守る選手が動いたあとに相手が いちばん こわい攻めをする様子。
export function answerMotion(
  quiz: Quiz,
  answer: Point,
  loft = false,
): Motion | null {
  const { rule } = quiz;
  const scene = sceneOf(quiz);
  if (rule.type === 'OFFSIDE_PASS') {
    const owner = quiz.scene.pieces.find((p) => p.id === rule.ownerId);
    const receiver = quiz.scene.pieces.find((p) => p.id === rule.playerId);
    return owner && receiver
      ? offsideMotion(owner, receiver, rule.to, rule.loft)
      : null;
  }
  if (rule.type === 'RUN_SPACE') {
    // 走りこむ選手が その場所へ走り、出し手は 点が高いほうの パスの種類で出す。
    const e = evaluateRun(
      scene,
      rule.ownerId,
      rule.playerId,
      answer,
      undefined,
      loft,
    );
    const plan = planPass(
      scene,
      rule.ownerId,
      answer,
      undefined,
      undefined,
      !!e?.loft,
      rule.playerId,
    );
    return plan ? passMotion(scene, plan) : null;
  }
  if (rule.type === 'PASS_GIVE') {
    const plan = planPass(
      scene,
      rule.ownerId,
      answer,
      undefined,
      undefined,
      loft,
    );
    return plan ? passMotion(scene, plan) : null;
  }
  if (rule.type === 'PASS_RECEIVE' || rule.type === 'DEFEND') {
    const start = quiz.scene.pieces.find((p) => p.id === rule.playerId);
    if (!start) return null;
    const pieces = quiz.scene.pieces.map((q) =>
      q.id === rule.playerId ? { ...q, x: answer.x, y: answer.y } : q,
    );
    const moved = { ...scene, pieces };
    // 動かした選手が先に その場所へ走り、そのあと ボールが動く。
    const kickAt =
      Math.hypot(answer.x - start.x, answer.y - start.y) / kidPhysics.runMs;
    let plan: PassPlan | null;
    if (rule.type === 'PASS_RECEIVE') {
      // 出し手は、採点と同じく点が高いほうの パスの種類を使う。
      const e = evaluateReceive(
        scene,
        rule.ownerId,
        rule.playerId,
        answer,
        undefined,
        loft,
      );
      plan = planPass(
        moved,
        rule.ownerId,
        answer,
        undefined,
        undefined,
        !!e?.loft,
      );
    } else {
      const m = modelOf(quiz, loft);
      plan = m ? topThreat(m, answer) : null;
    }
    if (!plan) return null;
    return withMove(
      passMotion(moved, plan, undefined, kickAt),
      rule.playerId,
      start,
      answer,
    );
  }
  return null;
}
