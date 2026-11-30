import { useSyncExternalStore } from 'react';
import type { BoardStore } from '../board/store';
import type {
  ArrowStyle,
  DrawingTool,
  TextSize,
} from '../domain/board/annotations';
import { writingJa as t, inkColors } from '../i18n/writing-ja';
export function ToolPalette({
  store,
  finish,
  cancel,
  choose,
}: {
  store: BoardStore;
  finish: () => void;
  cancel: () => void;
  choose: () => void;
}) {
  const s = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return (
    <nav className="writing-palette" aria-label={t.palette}>
      {(Object.keys(t.tools) as DrawingTool[]).map((tool) => (
        <button
          key={tool}
          className="secondary"
          aria-label={t.tools[tool]}
          aria-pressed={s.drawing.tool === tool}
          onClick={() => {
            choose();
            store.setDrawing({ tool, visible: true });
          }}
        >
          {t.tools[tool]}
        </button>
      ))}
      {s.drawing.tool === 'POLYGON' && (
        <>
          <button className="secondary" onClick={finish}>
            {t.finish}
          </button>
          <button className="secondary" onClick={cancel}>
            {t.cancel}
          </button>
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
        <button
          className="secondary"
          aria-label={t.undo}
          disabled={!s.annotationUndoCount}
          onClick={() => store.undoAnnotation()}
        >
          {t.undo}
        </button>
        <button
          className="secondary"
          aria-label={t.redo}
          disabled={!s.annotationRedoCount}
          onClick={() => store.undoAnnotation(true)}
        >
          {t.redo}
        </button>
        <button
          className="secondary"
          disabled={!s.annotations.length}
          onClick={() => {
            if (window.confirm(t.clearConfirm)) store.setAnnotations([]);
          }}
        >
          {t.clear}
        </button>
      </div>
      <div className="writing-mode">
        <label className="ink-check">
          <input
            type="checkbox"
            checked={o.fingerDraw}
            onChange={(e) => store.setDrawing({ fingerDraw: e.target.checked })}
          />
          {t.finger}
        </label>
        <span>{o.fingerDraw ? t.modeDraw : t.modeMove}</span>
      </div>
      <details className="writing-options">
        <summary>{t.options}</summary>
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
              />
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
          <button
            className="secondary"
            disabled={!selected}
            onClick={() => store.deleteAnnotation()}
          >
            {t.delete}
          </button>
        </div>
      </details>
      {o.legend && <p className="arrow-legend">{t.legendText}</p>}
      {o.tool === 'POLYGON' && <p className="options-hint">{t.polygonHint}</p>}
      {o.tool === 'CURVE' && <p className="options-hint">{t.curveHint}</p>}
    </div>
  );
}
