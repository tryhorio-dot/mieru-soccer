import { useMemo, useRef, useState } from 'react';
import type { BoardSnapshot } from '../domain/board/model';
import type { Quiz, QuizResponse } from '../domain/quiz/quiz';
import {
  judgeQuiz,
  movableIds,
  offsidePassFacts,
  quizTeams,
} from '../domain/quiz/quiz';
import type { TeamId } from '../domain/board/model';
import { contrastText } from '../domain/board/appearance';
import { boardJa, pieceLabel } from '../i18n/board-ja';
import { quizJa as t } from '../i18n/quiz-ja';
import { QuizStage } from './QuizStage';
import type { QuizMarks } from './QuizStage';
import type { QuizScore } from '../domain/quiz/score';
import {
  answerMotion,
  answerPoint,
  isScored,
  scoreAnswer,
} from '../domain/quiz/score';
import type { Motion } from '../domain/quiz/motion';
import type { Point } from '../domain/board/model';
import { gridStepM, reachM } from '../domain/quiz/evaluate';
import { QuizResult, altLetters } from './QuizResult';
import type { Selected } from './QuizResult';
import { playSound } from '../sound/sound';
import type { Points } from '../domain/progress/progress';
import { pointsOf } from '../domain/progress/progress';

// 問題を解く画面。フリーボードの「保存して試す」と、もんだいモードの両方で使う。
// 解いている間の位置はこの画面の中だけで持ち、ボードや作品には書き込まない。
export function QuizSession({
  base,
  quiz,
  backLabel,
  onBack,
  onNext,
  onResult,
}: {
  base: BoardSnapshot;
  quiz: Quiz;
  backLabel: string;
  onBack: () => void;
  onNext?: () => void;
  // 最初の答えの点（◎ 3・○ 1・△ 0、採点のない問題は 正解 3・まちがい 0）を知らせる。
  // もんだいモードで、ティキタカのレベルの解除に使う。やり直した答えは数えない。
  onResult?: (points: Points) => void;
}) {
  const reported = useRef(false);
  const report = (points: Points) => {
    if (reported.current) return;
    reported.current = true;
    onResult?.(points);
  };
  const [pieces, setPieces] = useState(quiz.scene.pieces);
  const [result, setResult] = useState<boolean | null>(null);
  // 点数で採点する問題（パスを だす・うける）の結果。
  const scored = isScored(quiz);
  const [score, setScore] = useState<QuizScore | null>(null);
  const [selected, setSelected] = useState<Selected>(-1);
  const [heat, setHeat] = useState(false);
  // フワッと：パスを だす では選んだパスの種類、パスを うける・まもる では浮き玉も使うか。
  const [loft, setLoft] = useState(false);
  const usesLoft =
    quiz.rule.type === 'PASS_GIVE' ||
    quiz.rule.type === 'PASS_RECEIVE' ||
    quiz.rule.type === 'RUN_SPACE' ||
    quiz.rule.type === 'DEFEND';
  // 答えたあとの動き（アニメーション）。key を変えると最初から再生する。
  const [motion, setMotion] = useState<{ m: Motion; key: number } | null>(null);
  const plays = useRef(0);
  const [motionStep, setMotionStep] = useState<
    'play' | 'result' | 'done' | null
  >(null);
  const [answered, setAnswered] = useState<Point | null>(null);
  const play = (to: Point, l: boolean) => {
    const m = answerMotion(quiz, to, l);
    setMotion(m ? { m, key: ++plays.current } : null);
  };
  // 選んだ選択肢（-1 は きみの こたえ）の動きを再生する。
  const playSelected = (i: Selected) => {
    if (!score || !answered) return;
    const alt = i >= 0 ? score.alternatives[i] : null;
    if (!alt) return play(answered, loft);
    // パスを だす は、その選択肢の パスの種類で。うける・まもる は、いまの フワッと の設定で。
    play(
      alt.to,
      quiz.rule.type === 'PASS_GIVE' ? 'loft' in alt && alt.loft : loft,
    );
  };
  const answer = (r: QuizResponse = {}) => {
    if (!scored) {
      const ok = judgeQuiz(quiz, pieces, r);
      setResult(ok);
      report(ok ? 3 : 0);
      playSound(ok ? 'great' : 'try');
      // オフサイド（パスつき）は、答えたあとにパスの動きを見せる。
      if (quiz.rule.type === 'OFFSIDE_PASS') play(quiz.rule.to, quiz.rule.loft);
      return;
    }
    const p = answerPoint(quiz, pieces, r);
    const s = p ? scoreAnswer(quiz, p, loft) : null;
    setScore(s);
    setSelected(-1);
    setAnswered(p);
    if (p && s) play(p, loft);
    setResult(s ? s.answer.rating !== 'TRY' : false);
    if (s) report(pointsOf(s.answer.rating));
    // ◎○△ で効果音を変える。
    playSound(
      s?.answer.rating === 'GREAT'
        ? 'great'
        : s?.answer.rating === 'GOOD'
          ? 'good'
          : 'try',
    );
  };
  const clear = () => {
    setResult(null);
    setScore(null);
    setMotion(null);
  };
  const rating = score?.answer.rating;
  // グラウンドに描く：きみの こたえ（実線）と、ほかの こたえ（点線・A〜C）、いい ばしょ マップ。
  const marks: QuizMarks | null = useMemo(
    () =>
      score
        ? {
            from: score.from,
            lines: [
              {
                to: score.answer.to,
                rating: score.answer.rating,
                strong: selected === -1,
                loft: 'loft' in score.answer && score.answer.loft,
              },
              ...score.alternatives.map((a, i) => ({
                to: a.to,
                rating: a.rating,
                label: altLetters[i],
                strong: selected === i,
                loft: 'loft' in a && a.loft,
              })),
            ],
            heat: heat && score.heat ? score.heat : null,
            cell: gridStepM(reachM(quiz.scene.pitch)),
          }
        : null,
    [score, selected, heat, quiz.scene.pitch],
  );
  const marked = quiz.scene.pieces.filter(
    (p) =>
      movableIds(quiz).includes(p.id) ||
      ((quiz.rule.type === 'IS_OFFSIDE' ||
        quiz.rule.type === 'OFFSIDE_PASS' ||
        quiz.rule.type === 'RUN_SPACE') &&
        p.id === quiz.rule.playerId),
  );
  // まもる問題は、どのパスをふさぐのかを言葉で示す（線はほかの味方にも出るため）。
  // 子どもがどちらのチームとして考えるかを、チーム色の目印で示す。
  const teams = quizTeams(quiz);
  const teamName = (id: TeamId) =>
    id === 'HOME' ? boardJa.home : boardJa.away;
  const teamColor = (id: TeamId) =>
    id === 'HOME'
      ? quiz.scene.appearance.homeColor
      : quiz.scene.appearance.awayColor;
  const rule = quiz.rule;
  const find = (id: string) => quiz.scene.pieces.find((p) => p.id === id);
  const blockFrom = rule.type === 'BLOCK_LANE' ? find(rule.ownerId) : undefined;
  const blockTo = rule.type === 'BLOCK_LANE' ? find(rule.targetId) : undefined;
  const block = blockFrom && blockTo ? { from: blockFrom, to: blockTo } : null;
  // オフサイド（パスつき）の解説：パスの瞬間の位置と、ボールがだれに行ったか。
  const offsideFacts = offsidePassFacts(quiz);
  const label = (id: string) => {
    const p = find(id);
    return p ? pieceLabel(p, 'NUMBER') : '';
  };
  const offsideExplain = (f: NonNullable<typeof offsideFacts>) => {
    const r = label(rule.type === 'OFFSIDE_PASS' ? rule.playerId : '');
    if (f.offside) return t.offsidePass.yes(r);
    if (f.others.length)
      return t.offsidePass.other(f.others.map(label).join('、'), r);
    if (f.level) return t.offsidePass.level(r);
    if (f.runs) return t.offsidePass.run(r);
    return t.offsidePass.onside(r);
  };
  return (
    // 動きのある答えでは「やったね！」をグラウンドに重ねず、答えの欄に出す（動きを隠さない）。
    <div className={'quiz-session' + (motion ? ' quiz-session-motion' : '')}>
      <div className="quiz-prompt">
        {/* 上の行：きみの チーム と、しゅるいを えらぶ（答えのボタンの列から はなして、まちがえて押さないように）。 */}
        <div className="quiz-prompt-top">
          {teams && (
            <p
              className="quiz-team"
              style={{
                background: teamColor(teams.you ?? teams.attacking),
                color: contrastText(teamColor(teams.you ?? teams.attacking)),
              }}
            >
              {t.youAre[teams.role](teamName(teams.you ?? teams.attacking))}
            </p>
          )}
          <button className="secondary quiz-back" onClick={onBack}>
            {backLabel}
          </button>
        </div>
        <h3>{quiz.question}</h3>
        {marked.length > 0 && (
          <p>
            {quiz.rule.type === 'IS_OFFSIDE'
              ? t.subject
              : quiz.rule.type === 'OFFSIDE_PASS'
                ? t.receiver
                : quiz.rule.type === 'RUN_SPACE'
                  ? t.runner
                  : quiz.rule.type === 'PASS_GIVE'
                    ? t.passer
                    : t.moveMark}
            {marked.map((p) => pieceLabel(p, 'NUMBER')).join('、')}
          </p>
        )}
        {block && (
          <p className="quiz-target">
            {t.blockPass(
              pieceLabel(block.from, 'NUMBER'),
              pieceLabel(block.to, 'NUMBER'),
            )}
          </p>
        )}
        {/* やりかたの説明は、答えるまで出す（答えたあとは グラウンドを大きく見せる）。 */}
        <p className="quiz-how" hidden={result !== null}>
          {quiz.rule.type === 'IS_OFFSIDE'
            ? t.offsideNote
            : quiz.rule.type === 'OFFSIDE_PASS'
              ? t.offsidePassNote
              : quiz.rule.type === 'RUN_SPACE'
                ? t.run
                : quiz.rule.type === 'FIND_SPACE'
                  ? t.tap(
                      quiz.rule.teamId === 'HOME' ? boardJa.home : boardJa.away,
                    )
                  : quiz.rule.type === 'PASS_GIVE'
                    ? t.give
                    : t.instruction}
        </p>
        {/* パスの種類：パスを だす は えらぶ、パスを うける・まもる は 浮き玉を使うかどうか。 */}
        {usesLoft &&
          (quiz.rule.type === 'PASS_GIVE' ? (
            <div
              className="quiz-pass-type"
              role="group"
              aria-label={t.passType}
            >
              {[false, true].map((l) => (
                <button
                  key={String(l)}
                  className="secondary"
                  aria-pressed={loft === l}
                  onClick={() => {
                    setLoft(l);
                    clear();
                  }}
                >
                  {l ? t.loft : t.ground}
                </button>
              ))}
            </div>
          ) : (
            <label className="quiz-loft-toggle">
              <input
                type="checkbox"
                checked={loft}
                onChange={(e) => {
                  setLoft(e.target.checked);
                  clear();
                }}
              />
              {quiz.rule.type === 'DEFEND'
                ? t.loftAllowedDefend
                : t.loftAllowedReceive}
            </label>
          ))}
      </div>
      <QuizStage
        key={quiz.id}
        base={base}
        quiz={quiz}
        pieces={pieces}
        setPieces={(p) => {
          setPieces(p);
          clear();
        }}
        reveal={result !== null}
        disabled={result === true && !scored}
        answer={answer}
        marks={marks}
        solved={rating === 'GREAT' || (!scored && result === true)}
        motion={motion}
        onMotionStep={setMotionStep}
      />
      <div className="quiz-answer">
        {quiz.rule.type === 'FIND_SPACE' && (
          <p className="quiz-keyboard">{t.spaceKeys}</p>
        )}
        {/* 答えるボタンは、操作音ではなく結果の効果音（◎○△）を鳴らす。 */}
        <div className="quiz-actions">
          {quiz.rule.type === 'OFFSIDE_PASS' ? (
            <>
              <button
                data-sound="none"
                disabled={result === true}
                aria-label={t.becomeOffside}
                onClick={() => answer({ offside: true })}
              >
                {t.become}
              </button>
              <button
                data-sound="none"
                disabled={result === true}
                aria-label={t.notOffside}
                onClick={() => answer({ offside: false })}
              >
                {t.notBecome}
              </button>
            </>
          ) : quiz.rule.type === 'IS_OFFSIDE' ? (
            <>
              <button
                data-sound="none"
                disabled={result === true}
                aria-label={t.offside}
                onClick={() => answer({ offside: true })}
              >
                {t.yes}
              </button>
              <button
                data-sound="none"
                disabled={result === true}
                aria-label={t.onside}
                onClick={() => answer({ offside: false })}
              >
                {t.no}
              </button>
            </>
          ) : (
            quiz.rule.type !== 'FIND_SPACE' &&
            quiz.rule.type !== 'RUN_SPACE' &&
            quiz.rule.type !== 'PASS_GIVE' && (
              <button
                data-sound="none"
                disabled={result === true && !scored}
                onClick={() => answer()}
              >
                {t.check}
              </button>
            )
          )}
          {(result === true || (scored && score)) && onNext && (
            <button className="quiz-next" onClick={onNext}>
              {t.next}
            </button>
          )}
          <button
            className="secondary"
            onClick={() => {
              setPieces(quiz.scene.pieces);
              clear();
            }}
          >
            {t.retry}
          </button>
        </div>
        {quiz.rule.type === 'IS_OFFSIDE' && result !== null && (
          <p>
            {judgeQuiz(quiz, pieces, { offside: true })
              ? t.offsideReason
              : t.onsideReason}
          </p>
        )}
        <div
          role="status"
          aria-live="polite"
          className={result === true ? 'quiz-success' : 'quiz-feedback'}
          key={String(result) + (rating ?? '')}
        >
          {rating
            ? rating === 'TRY'
              ? t.rating.TRY.head + ' ' + quiz.hint
              : t.rating[rating].head
            : result === true
              ? t.good
              : result === false
                ? t.near + ' ' + quiz.hint
                : ''}
        </div>
        {offsideFacts && result !== null && (
          <div className="quiz-offside-explain">
            <p>{offsideExplain(offsideFacts)}</p>
            <p className="quiz-offside-more">{t.offsideMore}</p>
            {motion && (
              <button
                className="secondary quiz-replay"
                onClick={() =>
                  quiz.rule.type === 'OFFSIDE_PASS' &&
                  play(quiz.rule.to, quiz.rule.loft)
                }
              >
                {t.replay}
              </button>
            )}
          </div>
        )}
        {score && (
          <>
            {motion && (
              <div className="quiz-motion-row">
                <button
                  className="secondary quiz-replay"
                  onClick={() => playSelected(selected)}
                >
                  {t.replay}
                </button>
                {/* 動きが終わってから、とおった／とられた を出す。 */}
                {motionStep && motionStep !== 'play' && (
                  <p
                    className={
                      'quiz-motion-label quiz-motion-' +
                      motion.m.outcome.toLowerCase()
                    }
                  >
                    {motion.m.outcome === 'PASS' ? t.motionPass : t.motionCut}
                  </p>
                )}
              </div>
            )}
            <QuizResult
              score={score}
              selected={selected}
              onSelect={(i) => {
                setSelected(i);
                playSelected(i);
              }}
              heat={heat}
              onHeat={setHeat}
            />
          </>
        )}
      </div>
    </div>
  );
}
