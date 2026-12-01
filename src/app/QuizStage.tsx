import { useEffect, useRef, useState } from 'react';
import type { BoardSnapshot, BoardPiece, Point } from '../domain/board/model';
import type { Quiz, QuizResponse } from '../domain/quiz/quiz';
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
import { boardJa, pieceLabel } from '../i18n/board-ja';
import { quizJa as t } from '../i18n/quiz-ja';
export function QuizStage({
  base,
  quiz,
  pieces,
  setPieces,
  reveal,
  disabled,
  answer,
}: {
  base: BoardSnapshot;
  quiz: Quiz;
  pieces: readonly BoardPiece[];
  setPieces: (p: readonly BoardPiece[]) => void;
  reveal: boolean;
  disabled: boolean;
  answer: (r: QuizResponse) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 600, height: 400 });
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
  );
  const allowed = movableIds(quiz);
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
  const marked =
    quiz.rule.type === 'IS_OFFSIDE' ? [quiz.rule.playerId] : allowed;
  // 光の輪の半径：コマの大きさ（描画と同じ値）より少し外側。
  const ring = { S: 12, M: 16, L: 21 }[quiz.scene.appearance.size] + 9;
  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      if (r.width > 0 && r.height > 0)
        setSize({ width: r.width, height: r.height });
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
    ctx.drawImage(
      renderBoard(
        quizBoard(base, quiz, pieces, reveal),
        size.width,
        size.height,
        ratio,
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
    );
    if (quiz.rule.type === 'FIND_SPACE') {
      const s = toScreen(point, v);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.strokeRect(s.x - 8, s.y - 8, 16, 16);
    }
  }, [base, quiz, pieces, reveal, size, point]);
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
    <div ref={host} className="quiz-stage">
      <canvas
        ref={canvas}
        aria-label={t.stage}
        role="img"
        tabIndex={quiz.rule.type === 'FIND_SPACE' ? 0 : -1}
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
          const p = hitPiece(pieces, start, view);
          if (
            quiz.rule.type !== 'FIND_SPACE' &&
            (!p || !allowed.includes(p.id))
          )
            return;
          drag.current = {
            pointer: event.pointerId,
            id: quiz.rule.type === 'FIND_SPACE' ? null : p!.id,
            offset: p ? { x: p.x - world.x, y: p.y - world.y } : { x: 0, y: 0 },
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
          if (d.id) move(d.id, { x: p.x + d.offset.x, y: p.y + d.offset.y });
          else if (Math.hypot(end.x - d.start.x, end.y - d.start.y) < 12) {
            setPoint(p);
            answer({ point: p });
          }
          drag.current = null;
        }}
        onPointerCancel={(event) => {
          contacts.current.delete(event.pointerId);
          cancel();
        }}
        onLostPointerCapture={() => {
          if (drag.current) cancel();
        }}
        onKeyDown={(event) => {
          if (disabled || quiz.rule.type !== 'FIND_SPACE') return;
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
      {/* 動かせる選手（オフサイドは答える選手）を、ゆっくり点滅する光の輪で示す。 */}
      <div className="quiz-highlights" aria-hidden="true">
        {pieces
          .filter((p) => marked.includes(p.id))
          .map((p) => {
            const s = toScreen(p, view);
            return (
              <span
                key={p.id}
                className={
                  'quiz-highlight' + (disabled ? ' quiz-highlight-done' : '')
                }
                style={{
                  left: s.x,
                  top: s.y,
                  width: ring * 2,
                  height: ring * 2,
                }}
              />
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
                style={{ left: s.x, top: s.y }}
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
