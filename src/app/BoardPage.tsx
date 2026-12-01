import { QuizControls } from './QuizControls';
import { PieceOptions } from './PieceOptions';
import { tacticsJa as tt } from '../i18n/tactics-ja';
import { Playback } from '../board/playback/playback';
import { StepControls } from './StepControls';
import { stepsJa as st } from '../i18n/steps-ja';
import { WorkspaceControls } from './WorkspaceControls';
import type { Workspace } from './workspace';
import { workspaceJa as wt } from '../i18n/workspace-ja';
import { Icon, IconButton } from '../ui/Icon';
import { OverlayControls, OverlayStatus } from './OverlayControls';
import {
  offsideAvailable,
  offsideDisplay,
  nextOffsideDisplay,
  visiblePieces,
} from '../domain/board/overlays';
import { ToolPalette, WritingOptions } from './WritingTools';
import { writingJa as w } from '../i18n/writing-ja';
import { annotationBounds } from '../domain/board/annotations';
import type { Point } from '../domain/board/model';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BoardStore } from '../board/store';
import { BoardInput } from '../board/input/board-input';
import { formatIds } from '../data/board';
import { toScreen } from '../domain/board/viewport';
import { visiblePoint } from '../domain/board/navigation';
import type { Viewport } from '../domain/board/viewport';
import { boardJa as t, pieceLabel } from '../i18n/board-ja';
import { BoardFormations } from './BoardFormations';
import { BoardOptions } from './BoardOptions';
import { ja } from '../i18n/ja';
export function BoardPage({
  store,
  workspace,
}: {
  store: BoardStore;
  workspace: Workspace;
}) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const ws = useSyncExternalStore(workspace.subscribe, workspace.getSnapshot);
  const pitchRef = useRef<HTMLCanvasElement>(null),
    piecesRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const inkRef = useRef<HTMLCanvasElement>(null),
    textDialogRef = useRef<HTMLDialogElement>(null);
  const [textPoint, setTextPoint] = useState<Point>({ x: 0, y: 0 }),
    [textValue, setTextValue] = useState('');
  const pieceDialogRef = useRef<HTMLDialogElement>(null);
  const controlRef = useRef<BoardInput | null>(null),
    dialogRef = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<Viewport | null>(null),
    [failed, setFailed] = useState(false),
    [panMode, setPanMode] = useState(false);
  const [playback] = useState(() => new Playback(store));
  const runtime = useSyncExternalStore(
    playback.subscribe,
    playback.getSnapshot,
  );
  const [presenting, setPresenting] = useState(false);
  const readOnly = presenting || runtime.playing || runtime.paused;
  useEffect(
    () =>
      playback.attach((frame) => controlRef.current?.setPlaybackFrame(frame)),
    [playback],
  );
  useEffect(() => {
    controlRef.current?.setReadOnly(readOnly);
  }, [readOnly]);
  useEffect(() => {
    if (!presenting) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
    };
  }, [presenting]);
  const format = state.pitch;
  const offsideMode = offsideAvailable(format)
    ? offsideDisplay(state.overlays)
    : 'OFF';
  useEffect(() => {
    if (
      !pitchRef.current ||
      !piecesRef.current ||
      !inkRef.current ||
      !overlayRef.current
    )
      return;
    let control: BoardInput;
    try {
      control = new BoardInput(
        pitchRef.current,
        piecesRef.current,
        store,
        setView,
        inkRef.current,
        (point) => {
          setTextPoint(point);
          setTextValue('');
          textDialogRef.current?.showModal();
        },
        overlayRef.current,
        (id) => {
          store.select(id);
          pieceDialogRef.current?.showModal();
        },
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
    <section
      className={
        'board-page' +
        (presenting ? ' presentation' : '') +
        (runtime.playing || runtime.paused ? ' playback-active' : '')
      }
      aria-labelledby="board-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && presenting) {
          setPresenting(false);
          return;
        }
        if (readOnly) return;
        if (
          event.target instanceof HTMLInputElement ||
          event.target instanceof HTMLTextAreaElement ||
          event.target instanceof HTMLSelectElement
        )
          return;
        if (
          (event.ctrlKey || event.metaKey) &&
          (event.key.toLowerCase() === 'z' || event.key.toLowerCase() === 'y')
        ) {
          event.preventDefault();
          store.undoAnnotation(
            event.shiftKey || event.key.toLowerCase() === 'y',
          );
        }
        if (event.key === 'Escape') controlRef.current?.cancelDrawing();
      }}
    >
      <div className="board-toolbar" inert={runtime.playing || runtime.paused}>
        <h1 className="visually-hidden" id="board-title">
          {t.title}
        </h1>
        <div className="board-tools">
          <WorkspaceControls workspace={workspace} />
          <QuizControls store={store} />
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
          <IconButton
            icon="restart_alt"
            label={t.reset}
            className="secondary"

            onClick={() => {
              if (window.confirm(t.resetConfirm)) store.reset();
            }}
          />
          <IconButton
            icon="settings"
            label={t.settings}
            className="secondary"

            aria-haspopup="dialog"
            aria-controls="board-settings"
            onClick={() => dialogRef.current?.showModal()}
          />
        </div>
      </div>
      <div
        className="board-commandbar"
        inert={runtime.playing || runtime.paused}
      >
        <div className="board-navigation">
          <IconButton
            icon="remove"
            label={t.zoomOut}
            className="secondary zoom-button"

            disabled={view?.zoom === 1}
            onClick={() => controlRef.current?.zoom(1 / 1.25)}
          />
          <output aria-label={t.zoomLabel}>
            {Math.round((view?.zoom ?? 1) * 100)}%
          </output>
          <IconButton
            icon="add"
            label={t.zoomIn}
            className="secondary zoom-button"

            disabled={view?.zoom === 4}
            onClick={() => controlRef.current?.zoom(1.25)}
          />
          <IconButton
            icon="fit_screen"
            label={t.fit}
            className="secondary"

            onClick={() => store.fitView()}
          />
          <IconButton
            icon="pan_tool"
            label={t.pan}
            className="secondary"

            aria-pressed={panMode}
            onClick={() => setPanMode(!panMode)}
          />
          <IconButton
            icon={state.overlays.labelMode === 'NUMBER' ? 'title' : 'numbers'}
            label={t.quickLabels}
            aria-pressed={state.overlays.labelMode === 'POSITION'}
            onClick={() =>
              store.setOverlays({
                labelMode:
                  state.overlays.labelMode === 'NUMBER' ? 'POSITION' : 'NUMBER',
                labels: true,
              })
            }
          />
          <IconButton
            icon="border_vertical"
            label={t.quickOffside}
            aria-pressed={
              offsideMode === 'MARKERS' ? 'mixed' : offsideMode === 'LINE'
            }
            aria-describedby="offside-display-state"
            badge={offsideMode === 'MARKERS' ? t.offsideBadge : undefined}
            disabled={!offsideAvailable(format)}
            onClick={() =>
              store.setOverlays(nextOffsideDisplay(state.overlays))
            }
          />
          <output
            id="offside-display-state"
            className="visually-hidden"
            aria-label={t.offsideStateLabel}
            aria-live="polite"
          >
            {t.offsideStates[offsideMode]}
          </output>
          <OverlayControls store={store} />
        </div>
        <WritingOptions store={store} />
      </div>
      <div className={'board-editor tools-' + state.drawing.side}>
        <ToolPalette
          disabled={readOnly}
          pieceMenu={() => {
            controlRef.current?.cancelDrawing();
            pieceDialogRef.current?.showModal();
          }}
          store={store}
          finish={() => controlRef.current?.finishPolygon()}
          cancel={() => controlRef.current?.cancelDrawing()}
          choose={() => setPanMode(false)}
        />
        <div
          className={'board-stage' + (panMode ? ' board-panning' : '')}
          data-rotation={view?.rotated ? 'portrait' : 'landscape'}
        >
          {failed ? (
            <p role="alert">{t.canvasError}</p>
          ) : (
            <>
              <canvas
                ref={pitchRef}
                aria-hidden="true"
                className="board-pitch"
              />
              <canvas
                ref={overlayRef}
                aria-hidden="true"
                className="board-overlays"
              />
              <canvas ref={inkRef} aria-hidden="true" className="board-ink" />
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
                  !readOnly &&
                  visiblePieces(state.pieces, state.overlays)
                    .filter((piece) => visiblePoint(piece, view))
                    .map((piece) => {
                      const point = toScreen(piece, view);

                      return (
                        <button
                          key={piece.id}
                          className="board-piece-target"
                          aria-label={pieceLabel(
                            piece,
                            state.overlays.labelMode,
                          )}
                          aria-description={
                            [
                              piece.isMe
                                ? tt.me +
                                  (piece.meName ? ' ' + piece.meName : '')
                                : '',
                              piece.bubble?.text,
                            ]
                              .filter(Boolean)
                              .join('。') || undefined
                          }
                          aria-pressed={state.selectedId === piece.id}
                          style={{ left: point.x, top: point.y }}
                          onFocus={() => store.select(piece.id)}
                          onClick={() => store.select(piece.id)}
                          onKeyDown={(event) => {
                            if (
                              controlRef.current?.moveWithKey(
                                piece.id,
                                event.key,
                              )
                            )
                              event.preventDefault();
                          }}
                        />
                      );
                    })}
              </div>
              <div className="board-piece-targets">
                {view &&
                  !readOnly &&
                  state.drawing.visible &&
                  state.annotations.map((a, i) => {
                    const b = annotationBounds(a),
                      point = toScreen(
                        {
                          x: (b.left + b.right) / 2,
                          y: (b.top + b.bottom) / 2,
                        },
                        view,
                      );
                    return (
                      <button
                        key={a.id}
                        className="board-piece-target"
                        style={{ left: point.x, top: point.y }}
                        aria-label={w.types[a.type] + ' ' + (i + 1)}
                        aria-pressed={state.selectedAnnotationId === a.id}
                        onFocus={() => store.selectAnnotation(a.id)}
                        onClick={() => store.selectAnnotation(a.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Delete' || e.key === 'Backspace') {
                            e.preventDefault();
                            store.deleteAnnotation();
                          } else if (
                            controlRef.current?.moveAnnotationWithKey(
                              a.id,
                              e.key,
                            )
                          )
                            e.preventDefault();
                        }}
                      />
                    );
                  })}
                {view &&
                  !readOnly &&
                  state.drawing.visible &&
                  state.annotations.map((a) => {
                    if (
                      a.id !== state.selectedAnnotationId ||
                      a.type !== 'arrow' ||
                      !a.control
                    )
                      return null;
                    const p = toScreen(a.control, view);
                    return (
                      <button
                        key={a.id + '-control'}
                        className="board-piece-target"
                        style={{ left: p.x, top: p.y }}
                        aria-label={w.control}
                        onKeyDown={(e) => {
                          if (
                            controlRef.current?.moveAnnotationWithKey(
                              a.id,
                              e.key,
                              true,
                            )
                          )
                            e.preventDefault();
                        }}
                      />
                    );
                  })}
              </div>
            </>
          )}
        </div>
      </div>
      <StepControls
        store={store}
        playback={playback}
        presenting={presenting}
        present={() => {
          controlRef.current?.cancelDrawing();
          setPanMode(false);
          setPresenting(!presenting);
        }}
      />
      {presenting && (
        <div className="presentation-overlays">
          <IconButton
            icon="border_vertical"
            label={t.quickOffside}
            disabled={!offsideAvailable(format)}
            aria-pressed={
              offsideMode === 'MARKERS' ? 'mixed' : offsideMode === 'LINE'
            }
            badge={offsideMode === 'MARKERS' ? t.offsideBadge : undefined}
            onClick={() =>
              store.setOverlays(nextOffsideDisplay(state.overlays))
            }
          />
          <OverlayControls store={store} />
        </div>
      )}
      <div
        className="formation-container"
        inert={runtime.playing || runtime.paused}
      >
        <BoardFormations store={store} />
      </div>

      <PieceOptions store={store} dialogRef={pieceDialogRef} />
      <dialog
        ref={textDialogRef}
        className="board-settings"
        aria-labelledby="writing-text-title"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const text = textValue.trim();
            if (!text) return;
            const o = store.getSnapshot().drawing;
            const a = {
              id: 'ink-' + crypto.randomUUID(),
              type: 'text' as const,
              pos: textPoint,
              text,
              size: o.textSize,
              color: o.color,
              widthM: o.widthM,
            };
            store.setAnnotations([...store.getSnapshot().annotations, a], a.id);
            textDialogRef.current?.close();
          }}
        >
          <h2 id="writing-text-title">{w.textTitle}</h2>
          <label>
            {w.text}
            <input
              aria-label={w.text}
              autoFocus
              required
              maxLength={80}
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
            />
          </label>
          <IconButton type="submit" icon="check" label={w.place} />
          <IconButton
            icon="close"
            label={w.close}
            onClick={() => textDialogRef.current?.close()}
          />
        </form>
      </dialog>
      {/* ボードの下の1行にまとめる情報（画面をスクロールさせない）。 */}
      <div className="board-info">
        {!presenting && state.steps.length === 1 && (
          <p className="step-hint">{st.hint}</p>
        )}
        <OverlayStatus store={store} />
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
        <p
          className="board-notice"
          role={ws.status === 'error' ? 'alert' : 'status'}
        >
          <Icon name="info" />
          {ws.message ||
            {
              loading: wt.loading,
              dirty: wt.dirty,
              saving: wt.saving,
              saved: wt.saved,
              error: wt.saveError,
            }[ws.status]}
        </p>
        <p className="board-rule">{t.ruleNotes[state.formatId]}</p>
      </div>
      <dialog
        className="board-settings"
        id="board-settings"
        ref={dialogRef}
        aria-labelledby="board-settings-title"
      >
        <div className="board-settings-heading">
          <h2 id="board-settings-title">{t.settings}</h2>
          <IconButton
            icon="close"
            label={t.closeSettings}
            className="secondary"

            onClick={() => dialogRef.current?.close()}
          />
        </div>
        <BoardOptions store={store} />
        <details className="board-guide">
          <summary>
            <Icon name="help" />
            {t.boardHelp}
          </summary>
          <p>{t.iconHelp}</p>
          <p>{t.noSave}</p>
          <p>{w.annotationKeys}</p>
          <p className="board-keyboard" id="board-keyboard">
            {t.keyboardHint}
          </p>
          <p>
            <a className="pen-trial-link" href="#pen-trial">
              {ja.openPen}
            </a>
          </p>
        </details>
        <IconButton
          icon="close"
          label={t.closeSettings}
          className="secondary board-settings-close"

          onClick={() => dialogRef.current?.close()}
        />
      </dialog>
    </section>
  );
}
