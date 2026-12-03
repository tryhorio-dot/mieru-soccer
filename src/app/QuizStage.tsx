import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { BoardSnapshot, BoardPiece, Point } from '../domain/board/model';
import type { Quiz, QuizResponse } from '../domain/quiz/quiz';
import type { Rating } from '../domain/quiz/evaluate';
import {
  attackSign,
  movableIds,
  quizBoard,
  quizTeams,
} from '../domain/quiz/quiz';
import {
  createViewport,
  hitPiece,
  toScreen,
  toWorld,
} from '../domain/board/viewport';
import { onPitch } from '../domain/board/overlays';
import { renderBoard } from '../export/png';
import { drawPieces } from '../board/render/board-renderer';
import { spriteLift } from '../board/render/pixel-players';
import type { Motion } from '../domain/quiz/motion';
import { at, ballAt } from '../domain/quiz/motion';
import { boardJa, pieceLabel } from '../i18n/board-ja';
import { playSound } from '../sound/sound';
import { quizJa as t } from '../i18n/quiz-ja';
// 採点の結果としてグラウンドに描くもの（パスの矢印・A〜C の目印・いい ばしょ マップ）。
export interface QuizMarks {
  from: Point;
  lines: {
    to: Point;
    rating: Rating;
    label?: string;
    strong: boolean;
    loft?: boolean; // 浮き玉（フワッと）は弧で描く
  }[];
  heat: { to: Point; rating: Rating }[] | null;
  cell: number; // マップのマスの大きさ（m）
}
const ratingColor: Record<Rating, string> = {
  GREAT: '#1e9e55',
  GOOD: '#e0a800',
  TRY: '#c53b3b',
};
const heatColor: Record<Rating, string> = {
  GREAT: '#8dffb0',
  GOOD: '#ffe066',
  TRY: '#ff6b6b',
};
function drawMarks(
  ctx: CanvasRenderingContext2D,
  marks: QuizMarks,
  view: ReturnType<typeof createViewport>,
) {
  ctx.save();
  if (marks.heat) {
    const size = marks.cell * view.scale;
    for (const h of marks.heat) {
      const s = toScreen(h.to, view);
      // 芝生の緑の上でも見えるよう、明るい色にする。
      ctx.globalAlpha = h.rating === 'TRY' ? 0.18 : 0.6;
      ctx.fillStyle = heatColor[h.rating];
      ctx.fillRect(s.x - size / 2, s.y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  }
  const from = toScreen(marks.from, view);
  // 強く出すもの（選んだ選択肢）を最後に描く。
  for (const line of [...marks.lines].sort(
    (a, b) => Number(a.strong) - Number(b.strong),
  )) {
    const to = toScreen(line.to, view);
    const tail = line.loft
      ? {
          x: (from.x + to.x) / 2 - (to.y - from.y) * 0.25,
          y: (from.y + to.y) / 2 + (to.x - from.x) * 0.25,
        }
      : from;
    const angle = Math.atan2(to.y - tail.y, to.x - tail.x);
    ctx.globalAlpha = line.strong ? 1 : 0.55;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = line.strong ? 7 : 5;
    ctx.setLineDash(line.label ? [10, 7] : []);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    // 浮き玉は、ふくらんだ弧にする（グラウンドの上から見ても、浮いていると分かるように）。
    const bend = line.loft
      ? {
          x: (from.x + to.x) / 2 - (to.y - from.y) * 0.25,
          y: (from.y + to.y) / 2 + (to.x - from.x) * 0.25,
        }
      : null;
    if (bend) ctx.quadraticCurveTo(bend.x, bend.y, to.x, to.y);
    else ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.strokeStyle = ratingColor[line.rating];
    ctx.lineWidth = line.strong ? 4 : 3;
    ctx.stroke();
    ctx.setLineDash([]);
    // 矢じり
    ctx.fillStyle = ratingColor[line.rating];
    ctx.beginPath();
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(
      to.x - 14 * Math.cos(angle - 0.45),
      to.y - 14 * Math.sin(angle - 0.45),
    );
    ctx.lineTo(
      to.x - 14 * Math.cos(angle + 0.45),
      to.y - 14 * Math.sin(angle + 0.45),
    );
    ctx.closePath();
    ctx.fill();
    if (line.label) {
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(to.x, to.y - 22, 12, 0, Math.PI * 2);
      ctx.fillStyle = '#fffdf3';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = ratingColor[line.rating];
      ctx.stroke();
      ctx.fillStyle = '#12372b';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(line.label, to.x, to.y - 21);
    }
  }
  ctx.restore();
}

// 矢印を1本描く（白いふちどりつき）。bend は浮き玉の弧、dash は点線。
function arrow(
  ctx: CanvasRenderingContext2D,
  from: Point,
  to: Point,
  color: string,
  bend: boolean,
  dash: boolean,
) {
  const mid = bend
    ? {
        x: (from.x + to.x) / 2 - (to.y - from.y) * 0.25,
        y: (from.y + to.y) / 2 + (to.x - from.x) * 0.25,
      }
    : from;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    if (bend) ctx.quadraticCurveTo(mid.x, mid.y, to.x, to.y);
    else ctx.lineTo(to.x, to.y);
  };
  ctx.save();
  ctx.setLineDash(dash ? [8, 7] : []);
  ctx.lineCap = 'round';
  path();
  ctx.strokeStyle = '#12372b';
  ctx.lineWidth = 7;
  ctx.stroke();
  path();
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.setLineDash([]);
  const angle = Math.atan2(to.y - mid.y, to.x - mid.x);
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(
    to.x - 15 * Math.cos(angle - 0.45),
    to.y - 15 * Math.sin(angle - 0.45),
  );
  ctx.lineTo(
    to.x - 15 * Math.cos(angle + 0.45),
    to.y - 15 * Math.sin(angle + 0.45),
  );
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#12372b';
  ctx.stroke();
  ctx.restore();
}
// オフサイド（パスつき）：ボールの通り道（白。浮き玉は弧）と、受ける選手の走る道（黄色の点線）。
function drawOffsidePass(
  ctx: CanvasRenderingContext2D,
  quiz: Quiz,
  view: ReturnType<typeof createViewport>,
) {
  const rule = quiz.rule;
  if (rule.type !== 'OFFSIDE_PASS') return;
  const owner = quiz.scene.pieces.find((p) => p.id === rule.ownerId);
  const receiver = quiz.scene.pieces.find((p) => p.id === rule.playerId);
  if (!owner || !receiver) return;
  const to = toScreen(rule.to, view);
  const r = toScreen(receiver, view);
  if (Math.hypot(to.x - r.x, to.y - r.y) > 20)
    arrow(ctx, r, to, '#ffd84d', false, true);
  arrow(ctx, toScreen(owner, view), to, '#ffffff', rule.loft, false);
}

// 相手の守備範囲の円（半径 4m。反応のあと約1秒で行ける範囲）。
const coverRadiusM = 4;
function drawCover(
  ctx: CanvasRenderingContext2D,
  quiz: Quiz,
  view: ReturnType<typeof createViewport>,
) {
  const rule = quiz.rule;
  if (rule.type !== 'RUN_SPACE') return;
  const team = quiz.scene.pieces.find((p) => p.id === rule.playerId)?.teamId;
  ctx.save();
  for (const p of quiz.scene.pieces) {
    if (p.kind !== 'PLAYER' || !p.teamId || p.teamId === team) continue;
    const s = toScreen(p, view);
    ctx.beginPath();
    ctx.arc(s.x, s.y, coverRadiusM * view.scale, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(197, 59, 59, 0.16)';
    ctx.fill();
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 235, 235, 0.85)';
    ctx.stroke();
  }
  ctx.restore();
}

export function QuizStage({
  base,
  quiz,
  pieces,
  setPieces,
  reveal,
  disabled,
  answer,
  marks = null,
  solved = false,
  motion = null,
  onMotionStep,
  movable,
  zone,
  trails,
  carrier = false,
  hold = 1.4,
  keepLast = false,
  badge = null,
  timer = null,
  hud = null,
  effect = null,
}: {
  base: BoardSnapshot;
  quiz: Quiz;
  pieces: readonly BoardPiece[];
  setPieces: (p: readonly BoardPiece[]) => void;
  reveal: boolean;
  disabled: boolean;
  answer: (r: QuizResponse) => void;
  // 答えたあとの動き。key が変わるたびに最初から再生する。
  motion?: { m: Motion; key: number } | null;
  // 動きの進み具合を知らせる（結果の札は、グラウンドを隠さないよう答えの欄に出すため）。
  onMotionStep?: (step: 'play' | 'result' | 'done' | null) => void;
  // 動かせる選手を、問題の種類とは別に決める（ティキタカ：タップでパス、味方はドラッグ）。
  movable?: readonly string[];
  // グラウンドに うすく塗る場所（ティキタカの「チャンスの場所」）。
  zone?: { x0: number; y0: number; x1: number; y1: number } | null;
  // 相手が迫ってきた道（ティキタカ：考えている間に動いた分を、うすい赤の線で見せる）。
  trails?: readonly { from: Point; to: Point }[];
  // 光らせる選手を「ボールを持つ選手」として、黄色の太い輪で目立たせる（ティキタカ）。
  carrier?: boolean;
  // 動きが終わってから、結果を見せて止める時間（秒）。0 なら すぐ done にする。
  hold?: number;
  // done のあとも、動きの最後の絵を出したままにする（ティキタカ：つぎの手の絵に そのまま つなぐ）。
  keepLast?: boolean;
  // グラウンドの右上に重ねる 短い知らせ（ティキタカ：「あいてが せまってくる！」）。
  // 重ねるので、出たり消えたりしても グラウンドの大きさは かわらない。
  badge?: string | null;
  // ボールを持つ選手の まわりの、のこり時間の輪（1 → 0。ティキタカ：うばわれるまで）。
  timer?: number | null;
  // グラウンドの上に重ねる 小さな表示（ティキタカ：つないだ パスの数）。
  hud?: ReactNode;
  // 結果の演出：クリアは 紙ふぶき、うばわれたら ゆれる（動きを減らす設定では出さない）。
  effect?: 'confetti' | 'shake' | null;
  marks?: QuizMarks | null;
  solved?: boolean; // ◎ で正解したら、光の輪の点滅を止める
}) {
  // タップで答える問題（空きスペース・パスを だす）。
  const tapping =
    quiz.rule.type === 'FIND_SPACE' ||
    quiz.rule.type === 'PASS_GIVE' ||
    quiz.rule.type === 'RUN_SPACE';
  const canvas = useRef<HTMLCanvasElement>(null),
    host = useRef<HTMLDivElement>(null),
    overlay = useRef<HTMLCanvasElement>(null);
  // 答えたあとの動きの進み具合（motion.key ごと）：
  // play 動いている → result 止まって結果（とおった／とられた）を見せる → done 終わり。
  const [phase, setPhase] = useState<{
    key: number;
    step: 'result' | 'done';
  } | null>(null);
  // 動きを減らす設定の端末では、動かさずに結果だけ見せる。
  const reduce =
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const step = motion
    ? phase?.key === motion.key
      ? phase.step
      : reduce
        ? 'result'
        : 'play'
    : null;
  const playing =
    step === 'play' ||
    (step === 'result' && !reduce) ||
    (step === 'done' && keepLast && !reduce);
  useEffect(() => onMotionStep?.(step), [step, onMotionStep]);
  // グラウンドの向き：答える前は欄の形（縦長なら縦向き）で決め、答えたあと（結果や動きを
  // 見せている間）は向きを変えない。結果の文で欄が低くなっても、グラウンドが回らないように。
  const [size, setSize] = useState({ width: 600, height: 400, rotated: false });
  const frozen = useRef(false);
  const freeze = reveal || !!motion || !!marks;
  // ResizeObserver より先に（描画の前に）知らせる。
  useLayoutEffect(() => {
    frozen.current = freeze;
  }, [freeze]);
  const [point, setPoint] = useState<Point>({
    x: quiz.scene.pitch.lengthM / 2,
    y: quiz.scene.pitch.widthM / 2,
  });
  const contacts = useRef(new Set<number>());
  const drag = useRef<{
    pointer: number;
    id: string | null;
    offset: Point;
    start: Point;
    before: readonly BoardPiece[];
  } | null>(null);
  const view = createViewport(
    size.width,
    size.height,
    quiz.scene.pitch.lengthM,
    quiz.scene.pitch.widthM,
    size.rotated,
  );
  const allowed = movable ?? movableIds(quiz);
  const teams = quizTeams(quiz);
  const attack = teams
    ? (() => {
        const sign = attackSign(teams.attacking, quiz.scene.homeAttacksRight);
        const center = {
          x: quiz.scene.pitch.lengthM / 2,
          y: quiz.scene.pitch.widthM / 2,
        };
        const a = toScreen(center, view),
          b = toScreen({ ...center, x: center.x + sign * 10 }, view);
        return {
          angle: Math.atan2(b.y - a.y, b.x - a.x),
          name: teams.attacking === 'HOME' ? boardJa.home : boardJa.away,
          color:
            teams.attacking === 'HOME'
              ? quiz.scene.appearance.homeColor
              : quiz.scene.appearance.awayColor,
        };
      })()
    : null;
  // 光らせる選手：オフサイドは答える選手、パスを だす はボールを持つ選手。
  const marked =
    quiz.rule.type === 'IS_OFFSIDE' ||
    quiz.rule.type === 'OFFSIDE_PASS' ||
    quiz.rule.type === 'RUN_SPACE'
      ? [quiz.rule.playerId]
      : quiz.rule.type === 'PASS_GIVE'
        ? [quiz.rule.ownerId]
        : allowed;
  // 光の輪の半径：コマの大きさ（描画と同じ値）より少し外側。
  // もんだい・ティキタカは ドット絵の選手。絵の中心は足もとより上にあるので、
  // つかむ所・光の輪・キーボード用のボタンを その分 上にずらす。
  const look = { ...quiz.scene.appearance, players: 'PIXEL' as const };
  const lift = spriteLift(look.size, view.scale);
  const ring = lift + 10;
  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      if (r.width > 0 && r.height > 0)
        setSize((prev) => ({
          width: r.width,
          height: r.height,
          rotated: frozen.current ? prev.rotated : r.height > r.width,
        }));
    });
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const c = canvas.current!;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.ceil(size.width * ratio);
    c.height = Math.ceil(size.height * ratio);
    const ctx = c.getContext('2d')!;
    // 動きの再生中は、動く選手とボールを上のキャンバスに描くので、ここでは描かない。
    const hidden =
      playing && motion
        ? new Set([...motion.m.tracks.map((tr) => tr.id)])
        : null;
    const shown = hidden
      ? pieces.filter((p) => p.kind !== 'BALL' && !hidden.has(p.id))
      : pieces;
    ctx.drawImage(
      renderBoard(
        quizBoard(base, quiz, shown, reveal),
        size.width,
        size.height,
        ratio,
        size.rotated,
      ),
      0,
      0,
    );
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const v = createViewport(
      size.width,
      size.height,
      quiz.scene.pitch.lengthM,
      quiz.scene.pitch.widthM,
      size.rotated,
    );
    // オフサイド（パスつき）：ボールの通り道と、受ける選手の走る道を描く（再生中は描かない）。
    if (quiz.rule.type === 'OFFSIDE_PASS' && !playing)
      drawOffsidePass(ctx, quiz, v);
    // スペース：答えたあと、相手の守備範囲（パスが届くまでに相手が行ける範囲）を円で重ねる。
    if (quiz.rule.type === 'RUN_SPACE' && reveal) drawCover(ctx, quiz, v);
    if (trails?.length && !playing) {
      ctx.save();
      ctx.lineCap = 'round';
      for (const tr of trails) {
        const a = toScreen(tr.from, v),
          b = toScreen(tr.to, v);
        if (Math.hypot(b.x - a.x, b.y - a.y) < 3) continue;
        const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        g.addColorStop(0, 'rgba(255, 90, 90, 0)');
        g.addColorStop(1, 'rgba(255, 90, 90, 0.75)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (zone) {
      const a = toScreen({ x: zone.x0, y: zone.y0 }, v),
        b = toScreen({ x: zone.x1, y: zone.y1 }, v);
      ctx.save();
      ctx.fillStyle = 'rgba(255, 216, 77, 0.1)';
      ctx.strokeStyle = 'rgba(255, 216, 77, 0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      const x = Math.min(a.x, b.x),
        y = Math.min(a.y, b.y),
        w = Math.abs(b.x - a.x),
        h = Math.abs(b.y - a.y);
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }
    // 動きの再生中は、矢印は隠す（いい ばしょ マップの色は出す）。
    if (marks) drawMarks(ctx, playing ? { ...marks, lines: [] } : marks, v);
    if (quiz.rule.type === 'FIND_SPACE') {
      const s = toScreen(point, v);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.strokeRect(s.x - 8, s.y - 8, 16, 16);
    }
  }, [
    base,
    quiz,
    pieces,
    reveal,
    size,
    point,
    marks,
    playing,
    motion,
    zone,
    trails,
  ]);
  // 答えたあとの動き：動く選手とボールを、上に重ねたキャンバスに毎フレーム描く。
  useEffect(() => {
    if (!motion) return;
    const m = motion.m,
      key = motion.key;
    if (reduce) {
      const id = window.setTimeout(() => setPhase({ key, step: 'done' }), 1500);
      return () => window.clearTimeout(id);
    }
    const c = overlay.current!;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.ceil(size.width * ratio);
    c.height = Math.ceil(size.height * ratio);
    const ctx = c.getContext('2d')!;
    const v = createViewport(
      size.width,
      size.height,
      quiz.scene.pitch.lengthM,
      quiz.scene.pitch.widthM,
      size.rotated,
    );
    const ids = new Set(m.tracks.map((tr) => tr.id));
    // 見やすいよう、実際より ゆっくり（0.6倍）動かす。終わったら少し止めて結果を見せる。
    const slow = 0.6;
    let frame = 0;
    // はじめのフレームの時刻から数える（requestAnimationFrame の時刻を使う）。
    let started = -1;
    const draw = (now: number) => {
      if (started < 0) started = now;
      const t = ((now - started) / 1000) * slow;
      const time = Math.min(t, m.duration);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const moving = pieces
        .filter((p) => ids.has(p.id))
        .map((p) => {
          const keys = m.tracks.find((tr) => tr.id === p.id)!.keys;
          return { ...p, ...at(keys, time) };
        });
      drawPieces(ctx, moving, v, '', undefined, true, 'NUMBER', look);
      // ボール：浮き玉は、地面の影と、高さのぶん上にずらした ボールで見せる。
      const b = ballAt(m, time);
      const s = toScreen(b, v);
      const lift = b.h * 26;
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, 7 - b.h * 2, 3.5 - b.h, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(s.x, s.y - lift, 7 + b.h * 3, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#1b1b1b';
      ctx.stroke();
      if (t >= m.duration)
        setPhase((ph) =>
          ph?.key === key && ph.step === 'result'
            ? ph
            : { key, step: 'result' },
        );
      if (t < m.duration + hold * slow) frame = requestAnimationFrame(draw);
      else setPhase({ key, step: 'done' });
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 再生は motion.key が変わったときだけ始める
  }, [motion?.key, size]);
  const local = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const r = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - r.left, y: event.clientY - r.top };
  };
  const move = (id: string, next: Point) => {
    if (disabled || !allowed.includes(id) || !onPitch(next, quiz.scene.pitch))
      return;
    setPieces(pieces.map((p) => (p.id === id ? { ...p, ...next } : p)));
  };
  const cancel = () => {
    if (drag.current) setPieces(drag.current.before);
    drag.current = null;
  };
  const keyPoint = (p: Point, key: string): Point | undefined => {
    const delta: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const d = delta[key];
    if (!d) return;
    const screen = toScreen(p, view);
    return toWorld(
      { x: screen.x + d.x * view.scale, y: screen.y + d.y * view.scale },
      view,
    );
  };
  useEffect(() => {
    const abort = () => {
      if (drag.current) setPieces(drag.current.before);
      drag.current = null;
      contacts.current.clear();
    };
    const hidden = () => {
      if (document.hidden) abort();
    };
    window.addEventListener('blur', abort);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('blur', abort);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [setPieces]);
  return (
    <div
      ref={host}
      className={'quiz-stage' + (effect === 'shake' ? ' quiz-shake' : '')}
      data-motion={step === 'done' ? 'done' : step ? 'playing' : 'none'}
    >
      <canvas
        ref={canvas}
        className="quiz-board"
        data-rotated={view.rotated ? 'true' : 'false'}
        aria-label={t.stage}
        role="img"
        tabIndex={tapping ? 0 : -1}
        onPointerDown={(event) => {
          if (disabled || (event.pointerType === 'mouse' && event.button !== 0))
            return;
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            /* 合成入力では捕捉できない場合がある。 */
          }
          contacts.current.add(event.pointerId);
          if (contacts.current.size > 1) {
            cancel();
            return;
          }
          const start = local(event),
            world = toWorld(start, view);
          // 動かせる選手を優先してつかむ（相手が すぐそばに いても、味方をつかめるように）。
          const p =
            hitPiece(
              pieces.filter((q) => allowed.includes(q.id)),
              start,
              view,
              lift,
            ) ?? hitPiece(pieces, start, view, lift);
          // 動かせる選手をつかんだらドラッグ、それ以外はタップで答える（タップの問題のとき）。
          const grab = p && allowed.includes(p.id) ? p : null;
          if (!tapping && !grab) return;
          drag.current = {
            pointer: event.pointerId,
            id: grab ? grab.id : null,
            offset: grab
              ? { x: grab.x - world.x, y: grab.y - world.y }
              : { x: 0, y: 0 },
            start,
            before: pieces,
          };
        }}
        onPointerMove={(event) => {
          const d = drag.current;
          if (!d || d.pointer !== event.pointerId || !d.id) return;
          const p = toWorld(local(event), view);
          move(d.id, { x: p.x + d.offset.x, y: p.y + d.offset.y });
        }}
        onPointerUp={(event) => {
          contacts.current.delete(event.pointerId);
          const d = drag.current;
          if (!d || d.pointer !== event.pointerId) return;
          const end = local(event),
            p = toWorld(end, view);
          const still = Math.hypot(end.x - d.start.x, end.y - d.start.y) < 12;
          if (d.id && still && tapping) {
            // タップで答える問題では、動かせる選手の上を ほとんど動かさずに離したら、
            // その選手を「動かした」ではなく、その場所を タップした（例：足もとへのパス）とする。
            setPieces(d.before);
            setPoint(p);
            answer({ point: p });
          } else if (d.id) {
            move(d.id, { x: p.x + d.offset.x, y: p.y + d.offset.y });
            playSound('move');
          } else if (still) {
            setPoint(p);
            answer({ point: p });
          }
          drag.current = null;
        }}
        // タッチのあと、ブラウザが遅れて送る「クリック」を止める。答えると下の欄が広がって
        // グラウンドが縮むため、そのクリックが「もういちど」などのボタンに当たってしまう。
        onTouchEnd={(event) => {
          if (event.cancelable) event.preventDefault();
        }}
        onPointerCancel={(event) => {
          contacts.current.delete(event.pointerId);
          cancel();
        }}
        onLostPointerCapture={() => {
          if (drag.current) cancel();
        }}
        onKeyDown={(event) => {
          if (disabled || !tapping) return;
          const next = keyPoint(point, event.key);
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            answer({ point });
          } else if (next) {
            event.preventDefault();
            if (onPitch(next, quiz.scene.pitch)) setPoint(next);
          }
        }}
      />
      {/* どちらが、どの向きに攻めているか。グラウンドが回転しても矢印は攻める向きを指す。 */}
      {attack && (
        <p className="quiz-attack" aria-hidden="true">
          <span>{t.attacks(attack.name)}</span>
          <span
            className="quiz-attack-arrow"
            style={{ rotate: attack.angle + 'rad', color: attack.color }}
          >
            ➜
          </span>
        </p>
      )}
      {hud && <div className="quiz-hud">{hud}</div>}
      {effect === 'confetti' && <Confetti />}
      {badge && (
        <p className="quiz-badge" role="status">
          {badge}
        </p>
      )}
      {/* 動かせる選手（オフサイドは答える選手）を、ゆっくり点滅する光の輪で示す。 */}
      <canvas
        ref={overlay}
        className="quiz-motion"
        aria-hidden="true"
        hidden={!playing}
      />
      <div className="quiz-highlights" aria-hidden="true">
        {pieces
          .filter((p) => marked.includes(p.id))
          .map((p) => {
            const s = toScreen(p, view);
            return (
              <span
                key={p.id}
                className={
                  'quiz-highlight' +
                  (carrier ? ' quiz-highlight-ball' : '') +
                  (disabled || solved ? ' quiz-highlight-done' : '')
                }
                style={{
                  left: s.x,
                  top: s.y - lift,
                  width: ring * 2,
                  height: ring * 2,
                }}
              >
                {carrier && timer !== null && (
                  <svg
                    className={
                      'quiz-timer' + (timer <= 0.375 ? ' quiz-timer-hurry' : '')
                    }
                    viewBox="0 0 100 100"
                  >
                    <circle
                      className="quiz-timer-back"
                      cx="50"
                      cy="50"
                      r="44"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="44"
                      pathLength={100}
                      strokeDasharray={Math.max(0, timer) * 100 + ' 100'}
                    />
                  </svg>
                )}
              </span>
            );
          })}
      </div>
      <div className="board-piece-targets">
        {pieces
          .filter((p) => allowed.includes(p.id))
          .map((p) => {
            const s = toScreen(p, view);
            return (
              <button
                key={p.id}
                className="board-piece-target"
                style={{ left: s.x, top: s.y - lift }}
                aria-label={pieceLabel(p, 'NUMBER')}
                disabled={disabled}
                onKeyDown={(event) => {
                  const next = keyPoint(p, event.key);
                  if (next) {
                    event.preventDefault();
                    move(p.id, next);
                  }
                }}
              />
            );
          })}
      </div>
    </div>
  );
}

// クリアの 紙ふぶき（CSS だけで動かす。並びは毎回同じ）。
const confettiColors = ['#ffd84d', '#2f6fd6', '#1e9e55', '#ff7a59', '#ffffff'];
function Confetti() {
  return (
    <div className="quiz-confetti" aria-hidden="true">
      {Array.from({ length: 28 }, (_, i) => (
        <span
          key={i}
          style={{
            left: ((i * 37) % 100) + '%',
            background: confettiColors[i % confettiColors.length],
            animationDelay: ((i * 53) % 600) + 'ms',
            animationDuration: 1400 + ((i * 71) % 900) + 'ms',
            rotate: ((i * 47) % 180) + 'deg',
          }}
        />
      ))}
    </div>
  );
}
