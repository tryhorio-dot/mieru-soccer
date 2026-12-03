import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { BoardStore } from '../board/store';
import type { FormatId } from '../domain/board/model';
import { defaultAppearance } from '../domain/board/model';
import { passDefaults } from '../domain/board/pass-lanes';
import type { Quiz } from '../domain/quiz/quiz';
import type { Motion } from '../domain/quiz/motion';
import type { Game, Turn } from '../domain/tikitaka/game';
import {
  maxPasses,
  newGame,
  pass,
  review,
  steal,
  tunings,
  tuningOf,
  worldAt,
} from '../domain/tikitaka/game';
import { unlockedLevel } from '../domain/progress/progress';
import { getProgress, loadProgress, subscribeProgress } from './progress-store';
import { quizFormatIds, quizSetup } from '../data/quiz-setup';
import { boardJa, pieceLabel } from '../i18n/board-ja';
import { quizJa } from '../i18n/quiz-ja';
import { tikitakaJa as t } from '../i18n/tikitaka-ja';
import { playSound } from '../sound/sound';
import { QuizStage } from './QuizStage';
import type { QuizMarks } from './QuizStage';

type FormatChoice = (typeof quizFormatIds)[number];
const newSeed = () => Math.floor(Math.random() * 2 ** 31);
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);

// さいごに えらんだレベル（ページを開いている間だけ覚える。はじめは レベル1）。
let lastLevel = 1;

// ティキタカ・モード。レベルが上がるほど 相手が速い（tuningOf）。設計は docs/tikitaka-plan.md「3」「17」。
export function TikiTakaPage({ store }: { store: BoardStore }) {
  const base = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [formatId, setFormatId] = useState<FormatChoice>(
    () => quizFormatIds.find((id: FormatId) => id === base.formatId) ?? 'F8',
  );
  const [seed, setSeed] = useState(newSeed);
  // 遊べるレベルは、れんしゅうの記録で ひらく（大人向けの「すべて解除」も）。
  useEffect(() => {
    void loadProgress();
  }, []);
  const progress = useSyncExternalStore(subscribeProgress, getProgress);
  const unlocked = unlockedLevel(progress.results, progress.unlockAll);
  const [chosen, setChosen] = useState(lastLevel);
  const level = Math.max(1, Math.min(chosen, unlocked));
  const start = useMemo(() => {
    for (let i = 0; i < 5; i++) {
      const g = newGame(quizSetup(formatId), seed + i, level);
      if (g) return g;
    }
    return null;
  }, [formatId, seed, level]);
  return start ? (
    <TikiTakaPlay
      key={formatId + ':' + seed + ':' + level}
      base={base}
      start={start}
      seed={seed}
      formatId={formatId}
      onFormat={setFormatId}
      onNext={() => setSeed(newSeed())}
      unlocked={unlocked}
      onLevel={(n) => {
        lastLevel = n;
        setChosen(n);
      }}
    />
  ) : (
    <p role="alert">{quizJa.mode.failed}</p>
  );
}

function TikiTakaPlay({
  base,
  start,
  seed,
  formatId,
  onFormat,
  onNext,
  unlocked,
  onLevel,
}: {
  base: ReturnType<BoardStore['getSnapshot']>;
  start: Game;
  seed: number;
  formatId: FormatChoice;
  onFormat: (id: FormatChoice) => void;
  onNext: () => void;
  unlocked: number;
  onLevel: (level: number) => void;
}) {
  const { stealS } = tuningOf(start.level);
  const [game, setGame] = useState(start);
  const [loft, setLoft] = useState(false);
  const [message, setMessage] = useState('');
  // パスの動きを見せている間の、つぎの状態と その手。
  const [pending, setPending] = useState<{ next: Game; turn: Turn } | null>(
    null,
  );
  const [motion, setMotion] = useState<{ m: Motion; key: number } | null>(null);
  const plays = useRef(0);
  const ended = game.status !== 'PLAY';
  const owner = game.pieces.find((p) => p.id === game.ownerId);
  // 考えている時間（秒）。その手の間だけ数え、パスの動きの間は止める。
  // 考えている間、みんなが動く（worldAt）。stealS 秒たつと、ボールを うばわれる。
  const [round, setRound] = useState(0);
  const turnKey =
    seed + ':' + round + ':' + game.turns.length + ':' + game.status;
  const [think, setThink] = useState<{ key: string; s: number }>({
    key: turnKey,
    s: 0,
  });
  const elapsed = think.key === turnKey ? think.s : 0;
  useEffect(() => {
    if (ended || pending) return;
    let start = -1;
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      if (start < 0) start = now;
      const s = Math.min(stealS, (now - start) / 1000);
      // 画面の書き直しは 1秒に 10回ほど（Duet でも重くならないように）。
      if (now - last >= 100 || s >= stealS) {
        last = now;
        setThink({ key: turnKey, s });
      }
      if (s < stealS) frame = requestAnimationFrame(tick);
      else {
        // 待ちすぎた：ボールを うばわれて おわり。
        setGame(steal(game));
        setMessage('');
        playSound('try');
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [turnKey, ended, pending, game, stealS]);
  // いま見えている位置：みんな 向かう先へ動いているところ。
  const shown = useMemo(() => worldAt(game, elapsed), [game, elapsed]);
  // 相手が迫ってきた道：その手の はじめの位置から、いま見えている位置まで。
  const trails = useMemo(
    () =>
      shown
        .filter((p) => p.teamId === 'AWAY' && game.targets[p.id])
        .map((p) => ({ from: game.pieces.find((q) => q.id === p.id)!, to: p })),
    [shown, game],
  );
  const approaching = trails.some((tr) => dist(tr.from, tr.to) > 0.5);
  // のこり 3秒をきったら「はやく パス！」。
  const hurry = !ended && !pending && elapsed >= stealS - 3;
  // ステージに渡す問題：ボールを持つ選手から パスを出す場面（パスを だす と同じ見せ方）。
  const quiz: Quiz = useMemo(
    () => ({
      id: 'tikitaka-' + seed + '-' + game.turns.length,
      question: t.title,
      hint: '',
      rule: { type: 'PASS_GIVE', ownerId: game.ownerId },
      scene: {
        pitch: game.pitch,
        pieces: game.pieces,
        homeAttacksRight: true,
        appearance: defaultAppearance,
        pass: { ...passDefaults, ownerId: null },
      },
    }),
    [game, seed],
  );
  const zone = useMemo(
    () => ({
      x0: (game.pitch.lengthM * 2) / 3,
      y0: game.pitch.widthM * 0.2,
      x1: game.pitch.lengthM,
      y1: game.pitch.widthM * 0.8,
    }),
    [game.pitch],
  );
  // ふりかえり：おわったら（動きを見せ終わったら）、「ここに だせば つながったかも」を光らせる。
  const hint = useMemo(
    () => (ended && !pending ? review(game) : null),
    [ended, pending, game],
  );
  const marks: QuizMarks | null = hint
    ? {
        from: hint.from,
        lines: [
          {
            to: hint.to,
            rating: 'GREAT',
            label: t.reviewMark,
            strong: true,
            loft: hint.loft,
          },
        ],
        heat: null,
        cell: 1,
      }
    : null;
  const effect =
    !ended || pending
      ? null
      : game.status === 'CLEAR' || game.status === 'LIMIT'
        ? 'confetti'
        : 'shake';
  const answer = (r: { point?: { x: number; y: number } }) => {
    if (!r.point || ended || pending) return;
    // タップした瞬間の位置（相手は そこまで迫っている）で、パスの結果を決める。
    const res = pass(game, shown, r.point, loft);
    if (!res.motion) {
      // 自分の足もとを さわっただけのときは 何もしない。
      if (!res.turn.dribble) setMessage(t.noReach);
      return;
    }
    setPending({ next: res.next, turn: res.turn });
    setMotion({ m: res.motion, key: ++plays.current });
    setMessage('');
  };
  // 動きを見せ終わったら、つぎの手へ。
  const onStep = (step: 'play' | 'result' | 'done' | null) => {
    if (step !== 'done' || !pending) return;
    const { next, turn } = pending;
    setPending(null);
    setMotion(null);
    setGame(next);
    playSound(
      next.status === 'CLEAR' || next.status === 'LIMIT'
        ? 'great'
        : turn.outcome === 'PASS'
          ? 'good'
          : 'try',
    );
    if (next.status === 'PLAY' && turn.dribble) setMessage(t.dribble);
    else if (next.status === 'PLAY' && turn.rating)
      setMessage(t.turn[turn.rating]);
  };
  const restart = () => {
    setGame(start);
    setRound((r) => r + 1);
    setPending(null);
    setMotion(null);
    setMessage('');
  };
  return (
    <section
      className="tikitaka-page quiz-page quiz-playing-page"
      aria-labelledby="tikitaka-title"
      data-seed={seed}
      data-format={formatId}
      data-status={game.status}
      data-passes={game.passes}
      data-level={game.level}
    >
      {/* 上のバーに「ティキタカ」が出ているので、見出しの名前は 読み上げだけにする。 */}
      <h1 id="tikitaka-title" className="visually-hidden">
        {t.title}
      </h1>
      <div className="quiz-session tikitaka-session quiz-session-motion">
        <div className="quiz-prompt">
          {/* レベル：ひらいた レベルだけ えらべる（かえると、同じ場面の はじめから）。 */}
          <div
            className="tikitaka-levels"
            role="group"
            aria-label={t.levelPick}
          >
            <span className="tikitaka-levels-label" aria-hidden="true">
              {t.levelLabel}
            </span>
            {tunings.map(({ level: n }) => (
              <button
                key={n}
                type="button"
                className="tikitaka-level-chip"
                aria-pressed={n === game.level}
                aria-label={t.level(n) + (n > unlocked ? t.locked : '')}
                title={n > unlocked ? t.lockedHint : undefined}
                disabled={n > unlocked}
                onClick={() => n !== game.level && onLevel(n)}
              >
                {n}
              </button>
            ))}
          </div>
          <p className="tikitaka-goal">{t.goal}</p>
          {/* 1行の 知らせ：さいしょは やりかた、そのあとは「いい パス！」や「せまってくる！」。
              行の高さを きめておき、文が かわっても グラウンドの大きさが かわらないようにする。 */}
          <p className="tikitaka-status tikitaka-message" aria-live="polite">
            {ended ? '' : message || (game.turns.length === 0 ? t.how : '')}
          </p>
          {owner && (
            <p className="tikitaka-owner visually-hidden">
              {t.passer}
              <strong>{pieceLabel(owner, 'NUMBER')}</strong>
            </p>
          )}
          <div
            className="quiz-pass-type"
            role="group"
            aria-label={quizJa.passType}
          >
            {[false, true].map((l) => (
              <button
                key={String(l)}
                className="secondary"
                aria-pressed={loft === l}
                onClick={() => setLoft(l)}
              >
                <PassIcon loft={l} />
                {l ? quizJa.loft : quizJa.ground}
              </button>
            ))}
          </div>
        </div>
        {/* 手が かわっても 同じグラウンドを使いつづける（作り直すと 画面が切りかわって見える）。 */}
        <QuizStage
          base={base}
          quiz={quiz}
          pieces={shown}
          setPieces={() => {}}
          reveal={false}
          disabled={ended || !!pending}
          answer={answer}
          movable={[]}
          motion={motion}
          onMotionStep={onStep}
          zone={zone}
          trails={ended || pending ? undefined : trails}
          carrier
          // パスが とおって つづくときは 止めずに、動きの最後の絵から つぎの手へ つなぐ。
          hold={pending?.next.status === 'PLAY' ? 0 : 1.4}
          keepLast
          marks={marks}
          effect={effect}
          timer={ended || pending ? null : 1 - elapsed / stealS}
          hud={
            <p className="tikitaka-dots" aria-hidden="true">
              {Array.from({ length: maxPasses }, (_, i) => (
                <span key={i} className={i < game.passes ? 'on' : undefined} />
              ))}
            </p>
          }
          badge={
            hurry
              ? t.hurry
              : approaching && !ended && !pending
                ? t.approaching
                : null
          }
        />
        <div className="quiz-answer">
          <p className="tikitaka-count" aria-live="polite">
            {t.passes(game.passes)}
          </p>
          {ended && (
            <div
              className={
                'tikitaka-result tikitaka-' + game.status.toLowerCase()
              }
              role="status"
            >
              <p className="tikitaka-result-head">
                {t.result[game.status as keyof typeof t.result]}
              </p>
              {hint && <p className="tikitaka-review">{t.review}</p>}
            </div>
          )}
          <div className="quiz-actions">
            {ended && (
              <button className="quiz-next" onClick={onNext}>
                {t.next}
              </button>
            )}
            <button className="secondary" onClick={restart}>
              {t.again}
            </button>
          </div>
          {/* 大人向け：人数制と説明は、たたんで いちばん下に置く（ホームへは 上のバーから）。 */}
          <details className="tikitaka-adult">
            <summary>{t.adult}</summary>
            <label className="quiz-format">
              <span>{boardJa.formatLabel}</span>
              <select
                aria-label={boardJa.formatLabel}
                value={formatId}
                onChange={(e) => {
                  const id = quizFormatIds.find((f) => f === e.target.value);
                  if (id) onFormat(id);
                }}
              >
                {quizFormatIds.map((id) => (
                  <option key={id} value={id}>
                    {boardJa.formats[id]}
                  </option>
                ))}
              </select>
            </label>
            <p className="quiz-page-note">{t.formatNote}</p>
          </details>
        </div>
      </div>
    </section>
  );
}

// パスの しゅるいの 絵：コロコロは まっすぐ、フワッとは 山なり。
function PassIcon({ loft }: { loft: boolean }) {
  return (
    <svg className="pass-icon" viewBox="0 0 32 16" aria-hidden="true">
      <path
        d={loft ? 'M3 14 Q16 -4 27 12' : 'M3 12 L27 12'}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeDasharray="3 3"
        strokeLinecap="round"
      />
      <circle cx="27" cy="12" r="3.5" fill="currentColor" />
    </svg>
  );
}
