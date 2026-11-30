import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BoardStore } from '../board/store';
import { BoardInput } from '../board/input/board-input';
import { formats, formatIds } from '../data/board';
import { toScreen } from '../domain/board/viewport';
import type { Viewport } from '../domain/board/viewport';
import { boardJa as t, pieceLabel } from '../i18n/board-ja';

export function BoardPage({ store }: { store: BoardStore }) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const pitchRef = useRef<HTMLCanvasElement>(null),
    piecesRef = useRef<HTMLCanvasElement>(null);
  const controlRef = useRef<BoardInput | null>(null);
  const [view, setView] = useState<Viewport | null>(null);
  const [failed, setFailed] = useState(false);
  const format = formats[state.formatId];
  useEffect(() => {
    if (!pitchRef.current || !piecesRef.current) return;
    let control: BoardInput;
    try {
      control = new BoardInput(
        pitchRef.current,
        piecesRef.current,
        store,
        setView,
      );
    } catch {
      let mounted = true;
      queueMicrotask(() => {
        if (mounted) setFailed(true);
      });
      return () => {
        mounted = false;
      };
    }
    controlRef.current = control;
    return () => {
      control.dispose();
      controlRef.current = null;
    };
  }, [store]);
  return (
    <section className="board-page" aria-labelledby="board-title">
      <div className="board-toolbar">
        <h1 id="board-title">{t.title}</h1>
        <div className="board-tools">
          <label>
            {t.formatLabel}
            <select
              aria-label={t.formatLabel}
              value={state.formatId}
              onChange={(event) => {
                const id = formatIds.find((id) => id === event.target.value);
                if (
                  id &&
                  id !== state.formatId &&
                  window.confirm(t.switchConfirm)
                )
                  store.reset(id);
              }}
            >
              {formatIds.map((id) => (
                <option key={id} value={id}>
                  {t.formats[id]}
                </option>
              ))}
            </select>
          </label>
          <button
            className="secondary"
            aria-label={t.reset}
            onClick={() => {
              if (window.confirm(t.resetConfirm)) store.reset();
            }}
          >
            <span className="board-reset-full">{t.reset}</span>
            <span className="board-reset-short">{t.resetShort}</span>
          </button>
        </div>
      </div>
      <p className="board-notice">{t.noSave}</p>
      <div
        className="board-stage"
        data-rotation={view?.rotated ? 'portrait' : 'landscape'}
      >
        {failed ? (
          <p role="alert">{t.canvasError}</p>
        ) : (
          <>
            <canvas ref={pitchRef} aria-hidden="true" className="board-pitch" />
            <canvas
              ref={piecesRef}
              aria-label={t.padLabel}
              aria-describedby="board-keyboard"
              role="img"
              tabIndex={-1}
              onKeyDown={(event) => {
                if (
                  controlRef.current?.moveWithKey(state.selectedId, event.key)
                )
                  event.preventDefault();
              }}
            />
            <div className="board-piece-targets">
              {view &&
                state.pieces.map((piece) => {
                  const point = toScreen(piece, view);
                  return (
                    <button
                      key={piece.id}
                      className="board-piece-target"
                      aria-label={pieceLabel(piece)}
                      aria-pressed={state.selectedId === piece.id}
                      style={{ left: point.x, top: point.y }}
                      onFocus={() => store.select(piece.id)}
                      onClick={() => store.select(piece.id)}
                      onKeyDown={(event) => {
                        if (
                          controlRef.current?.moveWithKey(piece.id, event.key)
                        )
                          event.preventDefault();
                      }}
                    />
                  );
                })}
            </div>
          </>
        )}
      </div>
      <div className="board-caption">
        <span>
          {t.formats[state.formatId]} · {format.lengthM} × {format.widthM}
          {t.metres} · {t.fullPitch}
        </span>
        <span>
          {t.goalSize} {format.goalWidthM} × {format.goalHeightM}
          {t.metres}
        </span>
      </div>
      <p className="board-rule">{t.ruleNotes[state.formatId]}</p>
      <p className="board-keyboard" id="board-keyboard">
        {t.keyboardHint}
      </p>
    </section>
  );
}
