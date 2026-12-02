import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { BoardStore } from '../board/store';
import type { BoardPiece, FormatId } from '../domain/board/model';
import { defaultAppearance } from '../domain/board/model';
import { passDefaults } from '../domain/board/pass-lanes';
import type { Quiz } from '../domain/quiz/quiz';
import type { Motion } from '../domain/quiz/motion';
import type { Game, Turn } from '../domain/tikitaka/game';
import {
  approachAt,
  approachMs,
  moveRangeM,
  movableIds,
  newGame,
  pass,
} from '../domain/tikitaka/game';
import { quizFormatIds, quizSetup } from '../data/quiz-setup';
import { boardJa, pieceLabel } from '../i18n/board-ja';
import { quizJa } from '../i18n/quiz-ja';
import { tikitakaJa as t } from '../i18n/tikitaka-ja';
import { playSound } from '../sound/sound';
import { QuizStage } from './QuizStage';

type FormatChoice = (typeof quizFormatIds)[number];
const newSeed = () => Math.floor(Math.random() * 2 ** 31);
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);

// ティキタカ・モード（レベル1：制限時間なし）。設計は docs/tikitaka-plan.md「3」。
export function TikiTakaPage({ store }: { store: BoardStore }) {
  const base = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [formatId, setFormatId] = useState<FormatChoice>(
    () => quizFormatIds.find((id: FormatId) => id === base.formatId) ?? 'F8',
  );
  const [seed, setSeed] = useState(newSeed);
  const start = useMemo(() => {
    for (let i = 0; i < 5; i++) {
      const g = newGame(quizSetup(formatId), seed + i);
      if (g) return g;
    }
    return null;
  }, [formatId, seed]);
  return start ? (
    <TikiTakaPlay
      key={formatId + ':' + seed}
      base={base}
      start={start}
      seed={seed}
      formatId={formatId}
      onFormat={setFormatId}
      onNext={() => setSeed(newSeed())}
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
}: {
  base: ReturnType<BoardStore['getSnapshot']>;
  start: Game;
  seed: number;
  formatId: FormatChoice;
  onFormat: (id: FormatChoice) => void;
  onNext: () => void;
}) {
  const [game, setGame] = useState(start);
  const [pieces, setPieces] = useState<readonly BoardPiece[]>(start.pieces);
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
  const range = moveRangeM(game.pitch);
  const movable = ended || pending ? [] : movableIds(game);
  // 考えている時間（秒）。その手の間だけ数え、パスの動きの間は止める。
  // 相手は、考えている間に守る位置へ だんだん迫ってくる（approachAt）。
  const turnKey = seed + ':' + game.turns.length + ':' + game.status;
  const [think, setThink] = useState<{ key: string; s: number }>({
    key: turnKey,
    s: 0,
  });
  const elapsed = think.key === turnKey ? think.s : 0;
  const farthest = Math.max(
    0,
    ...Object.entries(game.approach).map(([id, to]) => {
      const p = game.pieces.find((q) => q.id === id);
      return p ? dist(p, to) : 0;
    }),
  );
  useEffect(() => {
    if (ended || pending) return;
    let start = -1;
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      if (start < 0) start = now;
      const s = (now - start) / 1000;
      // 画面の書き直しは 1秒に 10回ほど（Duet でも重くならないように）。
      if (now - last >= 100) {
        last = now;
        setThink({ key: turnKey, s });
      }
      if (s * approachMs < farthest + 0.5) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [turnKey, ended, pending, farthest]);
  // いま見えている位置：相手は迫ったところ、味方は子どもが動かしたところ。
  const shown = useMemo(() => {
    const away = approachAt(game, elapsed);
    return away.map((p) =>
      p.teamId === 'HOME' ? (pieces.find((q) => q.id === p.id) ?? p) : p,
    );
  }, [game, elapsed, pieces]);
  // 1手で動かせる味方は1人だけ。ほかの味方は、その手の はじめの位置にもどす。
  // 動ける距離は、その手の はじめの位置から range まで。
  const move = (next: readonly BoardPiece[]) => {
    // 動かしたのは あおの選手だけ（相手は迫ってきて動いているので くらべない）。
    const changed = next.find((p) => {
      if (p.teamId !== 'HOME') return false;
      const now = pieces.find((q) => q.id === p.id);
      return now && (now.x !== p.x || now.y !== p.y);
    });
    if (!changed) return;
    const from = game.pieces.find((p) => p.id === changed.id)!;
    const d = dist(from, changed);
    const k = d > range ? range / d : 1;
    const to = {
      x: from.x + (changed.x - from.x) * k,
      y: from.y + (changed.y - from.y) * k,
    };
    setPieces(
      game.pieces.map((p) => (p.id === changed.id ? { ...p, ...to } : p)),
    );
    setMessage(t.moved(pieceLabel(changed, 'NUMBER')));
  };
  // 相手が迫ってきた道：その手の はじめの位置から、いま見えている位置まで。
  const trails = useMemo(
    () =>
      shown
        .filter((p) => p.teamId === 'AWAY' && game.approach[p.id])
        .map((p) => ({ from: game.pieces.find((q) => q.id === p.id)!, to: p })),
    [shown, game],
  );
  const approaching = trails.some((tr) => dist(tr.from, tr.to) > 0.5);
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
  const answer = (r: { point?: { x: number; y: number } }) => {
    if (!r.point || ended || pending) return;
    // タップした瞬間の位置（相手は そこまで迫っている）で、パスの結果を決める。
    const res = pass(game, shown, r.point, loft);
    if (!res.motion) {
      setMessage(t.noReach);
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
    setPieces(next.pieces);
    playSound(
      next.status === 'CLEAR' || next.status === 'LIMIT'
        ? 'great'
        : turn.outcome === 'PASS'
          ? 'good'
          : 'try',
    );
    if (next.status === 'PLAY' && turn.rating) setMessage(t.turn[turn.rating]);
  };
  const restart = () => {
    setGame(start);
    setPieces(start.pieces);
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
    >
      <div className="tikitaka-head">
        <h1 id="tikitaka-title">
          {t.title} <span className="tikitaka-level">{t.level(1)}</span>
        </h1>
      </div>
      <div className="quiz-session tikitaka-session quiz-session-motion">
        <div className="quiz-prompt">
          <p className="tikitaka-goal">{t.goal}</p>
          {/* 1行の 知らせ：さいしょは やりかた、そのあとは「いい パス！」や「せまってくる！」。
              行の高さを きめておき、文が かわっても グラウンドの大きさが かわらないようにする。 */}
          <p className="tikitaka-status tikitaka-message" aria-live="polite">
            {ended ? '' : message || (game.turns.length === 0 ? t.how : '')}
          </p>
          {owner && (
            <p className="tikitaka-owner">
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
          setPieces={move}
          reveal={false}
          disabled={ended || !!pending}
          answer={answer}
          movable={movable}
          motion={motion}
          onMotionStep={onStep}
          zone={zone}
          trails={ended || pending ? undefined : trails}
          carrier
          // パスが とおって つづくときは 止めずに、動きの最後の絵から つぎの手へ つなぐ。
          hold={pending?.next.status === 'PLAY' ? 0 : 1.4}
          keepLast
          badge={approaching && !ended && !pending ? t.approaching : null}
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
            <a className="button-link secondary" href="#">
              {t.home}
            </a>
          </div>
        </div>
      </div>
      {/* 大人向け：人数制と説明は、グラウンドの下（スクロールした先）に置く。 */}
      <div className="tikitaka-adult">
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
      </div>
    </section>
  );
}
