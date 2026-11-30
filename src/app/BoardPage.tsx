import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BoardStore } from '../board/store';
import { BoardInput } from '../board/input/board-input';
import { formatIds } from '../data/board';
import { toScreen } from '../domain/board/viewport';
import { visiblePoint } from '../domain/board/navigation';
import type { Viewport } from '../domain/board/viewport';
import { boardJa as t, pieceLabel } from '../i18n/board-ja';
import { BoardOptions } from './BoardOptions';
export function BoardPage({ store }: { store: BoardStore }) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const pitchRef = useRef<HTMLCanvasElement>(null),
    piecesRef = useRef<HTMLCanvasElement>(null);
  const controlRef = useRef<BoardInput | null>(null),
    dialogRef = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<Viewport | null>(null),
    [failed, setFailed] = useState(false),
    [panMode, setPanMode] = useState(false);
  const format = state.pitch;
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
  useEffect(() => {
    controlRef.current?.setPanMode(panMode);
  }, [panMode]);
  return (
    <section className="board-page" aria-labelledby="board-title">
      <div className="board-toolbar">
        <h1 id="board-title">{t.title}</h1>
        <div className="board-tools">
          <label>
            <span className="board-format-label">{t.formatLabel}</span>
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
          <button
            className="secondary"
            aria-label={t.settings}
            aria-haspopup="dialog"
            aria-controls="board-settings"
            onClick={() => dialogRef.current?.showModal()}
          >
            {t.settingsShort}
          </button>
        </div>
      </div>
      <p className="board-notice">{t.noSave}</p>
      <div className="board-navigation">
        <button
          className="secondary zoom-button"
          aria-label={t.zoomOut}
          disabled={view?.zoom === 1}
          onClick={() => controlRef.current?.zoom(1 / 1.25)}
        >
          {t.minus}
        </button>
        <output aria-label={t.zoomLabel}>
          {Math.round((view?.zoom ?? 1) * 100)}%
        </output>
        <button
          className="secondary zoom-button"
          aria-label={t.zoomIn}
          disabled={view?.zoom === 4}
          onClick={() => controlRef.current?.zoom(1.25)}
        >
          {t.plus}
        </button>
        <button
          className="secondary"
          aria-label={t.fit}
          onClick={() => store.fitView()}
        >
          {t.fit}
        </button>
        <button
          className="secondary"
          aria-label={t.pan}
          aria-pressed={panMode}
          onClick={() => setPanMode(!panMode)}
        >
          {t.panShort}
        </button>
      </div>
      <div
        className={'board-stage' + (panMode ? ' board-panning' : '')}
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
                state.pieces
                  .filter((piece) => visiblePoint(piece, view))
                  .map((piece) => {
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
          {t.metres} · {t.views[state.viewMode]}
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
      <dialog
        className="board-settings"
        id="board-settings"
        ref={dialogRef}
        aria-labelledby="board-settings-title"
      >
        <div className="board-settings-heading">
          <h2 id="board-settings-title">{t.settings}</h2>
          <button
            className="secondary"
            aria-label={t.closeSettings}
            onClick={() => dialogRef.current?.close()}
          >
            {t.closeSettings}
          </button>
        </div>
        <BoardOptions store={store} />
        <button
          className="secondary board-settings-close"
          aria-label={t.closeSettings}
          onClick={() => dialogRef.current?.close()}
        >
          {t.closeSettings}
        </button>
      </dialog>
    </section>
  );
}
