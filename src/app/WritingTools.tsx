import { tacticsJa as tt } from '../i18n/tactics-ja';
import { stepsJa as st } from '../i18n/steps-ja';
import { pieceLabel } from '../i18n/board-ja';
import { Icon, IconButton } from '../ui/Icon';
import type { IconName } from '../ui/Icon';
import { Fragment, useSyncExternalStore } from 'react';
import type { BoardStore } from '../board/store';
import type {
  ArrowStyle,
  DrawingTool,
  TextSize,
} from '../domain/board/annotations';
import { writingJa as t, inkColors } from '../i18n/writing-ja';
const groupEnds: readonly DrawingTool[] = [
  'MOVE',
  'CURVE',
  'POLYGON',
  'ERASER',
];
export function ToolPalette({
  store,
  finish,
  cancel,
  choose,
  disabled = false,
  pieceMenu,
}: {
  store: BoardStore;
  finish: () => void;
  cancel: () => void;
  choose: () => void;
  disabled?: boolean;
  pieceMenu: () => void;
}) {
  const s = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const toolIcons: Record<DrawingTool, IconName> = {
    MOVE: 'open_with',
    FREEHAND: 'edit',
    ARROW: 'arrow_right_alt',
    CURVE: 'turn_slight_right',
    ELLIPSE: 'circle',
    RECT: 'rectangle',
    POLYGON: 'polyline',
    TEXT: 'title',
    ERASER: 'ink_eraser',
  };
  return (
    <nav className="writing-palette" aria-label={t.palette} inert={disabled}>
      {(Object.keys(t.tools) as DrawingTool[]).map((tool) => (
        <Fragment key={tool}>
          <IconButton
            icon={toolIcons[tool]}
            label={t.tools[tool]}
            aria-pressed={s.drawing.tool === tool}
            onClick={() => {
              choose();
              store.setDrawing({ tool, visible: true });
            }}
          />
          {/* 道具を なかまごとに 区切る（うごかす／線／形／文字・けす）。 */}
          {groupEnds.includes(tool) && (
            <span className="palette-sep" aria-hidden="true" />
          )}
        </Fragment>
      ))}
      <IconButton icon="me" label={tt.playerMenu} onClick={pieceMenu} />
      {s.drawing.tool === 'POLYGON' && (
        <>
          <IconButton icon="check" label={t.finish} onClick={finish} />
          <IconButton icon="close" label={t.cancel} onClick={cancel} />
        </>
      )}
    </nav>
  );
}
export function WritingOptions({ store }: { store: BoardStore }) {
  const s = useSyncExternalStore(store.subscribe, store.getSnapshot),
    o = s.drawing;
  const selected = s.annotations.find((a) => a.id === s.selectedAnnotationId);
  const changeColor = (color: string) => {
    store.setDrawing({ color });
    if (selected) store.editAnnotation({ ...selected, color });
  };
  return (
    <div className="writing-controls">
      <div className="writing-actions">
        <IconButton
          icon="undo"
          label={t.undo}
          disabled={!s.annotationUndoCount}
          onClick={() => store.undoAnnotation()}
        />
        <IconButton
          icon="redo"
          label={t.redo}
          disabled={!s.annotationRedoCount}
          onClick={() => store.undoAnnotation(true)}
        />
        <IconButton
          icon="delete"
          label={t.clear}
          disabled={!s.annotations.length}
          onClick={() => {
            if (window.confirm(t.clearConfirm)) store.setAnnotations([]);
          }}
        />
      </div>
      <div className="writing-mode">
        <label className="ink-check">
          <input
            type="checkbox"
            aria-label={t.finger}
            checked={o.fingerDraw}
            onChange={(e) => store.setDrawing({ fingerDraw: e.target.checked })}
          />
          {t.fingerShort}
        </label>
        <span className="current-tool">{t.tools[o.tool]}</span>
        <span className="visually-hidden">
          {o.fingerDraw ? t.modeDraw : t.modeMove}
        </span>
      </div>
      <details className="writing-options">
        <summary aria-label={t.options}>
          <Icon name="palette" />
          <span className="writing-options-title">{t.options}</span>
        </summary>
        <div className="writing-properties">
          <fieldset className="ink-colors">
            <legend>{t.color}</legend>
            {inkColors.map((color, i) => (
              <button
                key={color}
                type="button"
                style={{ backgroundColor: color }}
                aria-label={t.colors[i]}
                title={t.colors[i]}
                aria-pressed={(selected?.color ?? o.color) === color}
                onClick={() => changeColor(color)}
              >
                {(selected?.color ?? o.color) === color && (
                  <Icon name="check" />
                )}
              </button>
            ))}
          </fieldset>
          <label>
            {t.width}
            <select
              aria-label={t.width}
              value={selected?.widthM ?? o.widthM}
              onChange={(e) => {
                const widthM = Number(e.target.value);
                store.setDrawing({ widthM });
                if (selected) store.editAnnotation({ ...selected, widthM });
              }}
            >
              {[0.15, 0.3, 0.6].map((v, i) => (
                <option key={v} value={v}>
                  {t.widths[i]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.style}
            <select
              aria-label={t.style}
              value={selected?.type === 'arrow' ? selected.style : o.arrowStyle}
              onChange={(e) => {
                const style = e.target.value as ArrowStyle;
                store.setDrawing({ arrowStyle: style });
                if (selected?.type === 'arrow')
                  store.editAnnotation({ ...selected, style });
              }}
            >
              {(Object.keys(t.styles) as ArrowStyle[]).map((v) => (
                <option key={v} value={v}>
                  {t.styles[v]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.textSize}
            <select
              aria-label={t.textSize}
              value={selected?.type === 'text' ? selected.size : o.textSize}
              onChange={(e) => {
                const size = e.target.value as TextSize;
                store.setDrawing({ textSize: size });
                if (selected?.type === 'text')
                  store.editAnnotation({ ...selected, size });
              }}
            >
              {(Object.keys(t.sizes) as TextSize[]).map((v) => (
                <option key={v} value={v}>
                  {t.sizes[v]}
                </option>
              ))}
            </select>
          </label>
          <label className="ink-check">
            <input
              type="checkbox"
              checked={
                selected?.type === 'rect' || selected?.type === 'ellipse'
                  ? selected.filled
                  : o.filled
              }
              onChange={(e) => {
                const filled = e.target.checked;
                store.setDrawing({ filled });
                if (selected?.type === 'rect' || selected?.type === 'ellipse')
                  store.editAnnotation({ ...selected, filled });
              }}
            />
            {t.filled}
          </label>
          <label className="ink-check">
            <input
              type="checkbox"
              checked={o.pressure}
              onChange={(e) => store.setDrawing({ pressure: e.target.checked })}
            />
            {t.pressure}
          </label>
          <p className="options-hint">{t.fingerHint}</p>
          <label className="ink-check">
            <input
              type="checkbox"
              checked={o.visible}
              onChange={(e) => store.setDrawing({ visible: e.target.checked })}
            />
            {t.visible}
          </label>
          <label className="ink-check">
            <input
              type="checkbox"
              checked={o.legend}
              onChange={(e) => store.setDrawing({ legend: e.target.checked })}
            />
            {t.legend}
          </label>
          <label>
            {t.side}
            <select
              aria-label={t.side}
              value={o.side}
              onChange={(e) =>
                store.setDrawing({
                  side: e.target.value === 'right' ? 'right' : 'left',
                })
              }
            >
              <option value="left">{t.left}</option>
              <option value="right">{t.right}</option>
            </select>
          </label>
          <label>
            {t.selection}
            <select
              aria-label={t.selection}
              value={s.selectedAnnotationId ?? ''}
              onChange={(e) => store.selectAnnotation(e.target.value || null)}
            >
              <option value="">{t.none}</option>
              {s.annotations.map((a, i) => (
                <option key={a.id} value={a.id}>
                  {t.types[a.type]} {i + 1}
                  {a.type === 'text' ? ' ' + a.text : ''}
                </option>
              ))}
            </select>
          </label>
          {selected && (
            <label className="ink-check">
              <input
                type="checkbox"
                checked={s.sharedAnnotations.some((a) => a.id === selected.id)}
                onChange={(e) =>
                  store.shareAnnotation(selected.id, e.target.checked)
                }
              />
              {st.allSteps}
            </label>
          )}
          {selected?.type === 'arrow' && (
            <label>
              {st.attach}
              <select
                aria-label={st.attached}
                value={selected.attachedPieceId ?? ''}
                onChange={(e) => {
                  const { attachedPieceId: unused, ...arrow } = selected;
                  void unused;
                  store.editAnnotation(
                    e.target.value
                      ? { ...arrow, attachedPieceId: e.target.value }
                      : arrow,
                  );
                }}
              >
                <option value="">{st.detached}</option>
                {s.pieces.map((piece) => (
                  <option key={piece.id} value={piece.id}>
                    {pieceLabel(piece, s.overlays.labelMode)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {selected?.type === 'text' && (
            <label>
              {t.editText}
              <input
                aria-label={t.editText}
                maxLength={80}
                value={selected.text}
                onChange={(e) =>
                  store.editAnnotation({ ...selected, text: e.target.value })
                }
              />
            </label>
          )}
          <IconButton
            icon="delete"
            label={t.delete}
            disabled={!selected}
            onClick={() => store.deleteAnnotation()}
          />
        </div>
      </details>
      {o.legend && <p className="arrow-legend">{t.legendText}</p>}
      {o.tool === 'POLYGON' && <p className="options-hint">{t.polygonHint}</p>}
      {o.tool === 'CURVE' && <p className="options-hint">{t.curveHint}</p>}
    </div>
  );
}
