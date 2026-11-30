import { IconButton } from '../ui/Icon';
import { includeOutsidePlayers } from '../data/overlay-defaults';
import { useRef, useState, useSyncExternalStore } from 'react';
import type { BoardStore } from '../board/store';
import type { BoardPiece } from '../domain/board/model';
import {
  offsideAvailable,
  offsideLines,
  shownOffsideLines,
} from '../domain/board/overlays';
import type { OverlayOptions } from '../domain/board/overlays';
import { overlayJa as t } from '../i18n/overlay-ja';
import { pieceLabel } from '../i18n/board-ja';
function Help({ kind }: { kind: keyof typeof t.help }) {
  return (
    <details className="overlay-help">
      <summary>{'？ ' + t.helpNames[kind]}</summary>
      <svg viewBox="0 0 240 120" role="img" aria-label={t.helpNames[kind]}>
        <rect
          x="5"
          y="5"
          width="230"
          height="110"
          fill="#23734b"
          stroke="#fff"
        />
        {kind === 'offside' ? (
          <>
            <path d="M120 5v110" stroke="#fff" />
            <path
              d="M182 5v110"
              stroke="#ffdb8f"
              strokeWidth="3"
              strokeDasharray="5 4"
            />
            <circle cx="182" cy="35" r="9" fill="#e65b58" />
            <circle cx="218" cy="65" r="9" fill="#e65b58" />
            <circle cx="202" cy="88" r="9" fill="#70b7ff" />
          </>
        ) : kind === 'cover' ? (
          <>
            <circle
              cx="120"
              cy="60"
              r="43"
              fill="#70b7ff50"
              stroke="#b9e7ff"
              strokeWidth="2"
            />
            <circle cx="120" cy="60" r="9" fill="#70b7ff" stroke="#fff" />
          </>
        ) : kind === 'territory' ? (
          <>
            <path d="M6 6h114v108H6z" fill="#4185ff60" />
            <path d="M120 6h114v108H120z" fill="#ff6d6d60" />
            <path d="M120 6v108" stroke="#fff" />
            <circle cx="62" cy="60" r="9" fill="#70b7ff" />
            <circle cx="178" cy="60" r="9" fill="#e65b58" />
          </>
        ) : (
          <path
            d="M82 5v110M158 5v110M5 42h230M5 78h230"
            stroke="#fff"
            strokeDasharray="5 4"
          />
        )}
      </svg>
      <p>{t.help[kind]}</p>
      {kind === 'offside' && <p>{t.reminder}</p>}
      {kind === 'territory' && <p>{t.coincident}</p>}
    </details>
  );
}
function RadiusForm({
  label,
  value,
  apply,
  reset,
}: {
  label: string;
  value: number;
  apply: (radius: number) => void;
  reset?: () => void;
}) {
  const [draft, setDraft] = useState(String(value)),
    [message, setMessage] = useState('');
  return (
    <form
      className="overlay-radius"
      onSubmit={(e) => {
        e.preventDefault();
        const radius = Number(draft);
        if (!Number.isFinite(radius) || radius <= 0) {
          setMessage(t.invalidRadius);
          return;
        }
        apply(radius);
        setMessage(t.applied);
      }}
    >
      <label>
        {label}
        <input
          aria-label={label}
          type="number"
          step="any"
          required
          min="0.01"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      </label>
      <IconButton icon="check" label={t.apply} type="submit" />
      {reset && (
        <IconButton icon="restart_alt" label={t.resetRadius} onClick={reset} />
      )}
      <p role="status">{message}</p>
    </form>
  );
}
export function OverlayControls({ store }: { store: BoardStore }) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot),
    o = state.overlays,
    dialog = useRef<HTMLDialogElement>(null);
  const allowed = offsideAvailable(state.pitch),
    players = state.pieces.filter((p) => p.kind === 'PLAYER'),
    selected = players.find((p) => p.id === state.selectedId);
  const check = (
    key:
      | 'offsideLine'
      | 'highlightOffside'
      | 'coverCircles'
      | 'territory'
      | 'includeGk'
      | 'labels'
      | 'awayTeam',
    label: string,
    disabled = false,
  ) => (
    <label className="overlay-check">
      <input
        type="checkbox"
        checked={disabled ? false : o[key]}
        disabled={disabled}
        onChange={(e) => store.setOverlays({ [key]: e.target.checked })}
      />
      {label}
    </label>
  );
  return (
    <>
      <IconButton
        icon="layers"
        label={t.open}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      />
      <dialog
        ref={dialog}
        className="board-settings overlay-settings"
        aria-labelledby="overlay-heading"
      >
        <div className="board-settings-heading">
          <h2 id="overlay-heading">{t.open}</h2>
          <IconButton
            icon="close"
            label={t.close}
            onClick={() => dialog.current?.close()}
          />
        </div>
        <div className="overlay-grid">
          <fieldset>
            <legend>{t.offside}</legend>
            {check('offsideLine', t.offside, !allowed)}
            {check('highlightOffside', t.highlight, !allowed)}
            {!allowed && (
              <p>{state.pitch.id === 'F5' ? t.futsalDisabled : t.disabled}</p>
            )}
            <label>
              {t.target}
              <select
                aria-label={t.target}
                value={o.offsideTarget}
                disabled={!allowed}
                onChange={(e) =>
                  store.setOverlays({
                    offsideTarget: e.target
                      .value as OverlayOptions['offsideTarget'],
                  })
                }
              >
                {(
                  Object.keys(t.targets) as OverlayOptions['offsideTarget'][]
                ).map((v) => (
                  <option key={v} value={v}>
                    {t.targets[v]}
                  </option>
                ))}
              </select>
            </label>
            <Help kind="offside" />
          </fieldset>
          <fieldset>
            <legend>{t.cover}</legend>
            {check('coverCircles', t.cover)}
            <RadiusForm
              key={'all-' + o.coverRadiusM}
              label={t.globalRadius}
              value={o.coverRadiusM}
              apply={(coverRadiusM) => store.setOverlays({ coverRadiusM })}
            />
            <label>
              {t.player}
              <select
                aria-label={t.player}
                value={selected?.id ?? ''}
                onChange={(e) => store.select(e.target.value)}
              >
                <option value="">{t.choosePlayer}</option>
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {pieceLabel(p)}
                  </option>
                ))}
              </select>
            </label>
            {selected && (
              <RadiusForm
                key={
                  selected.id + '-' + (selected.coverRadiusM ?? o.coverRadiusM)
                }
                label={t.playerRadius}
                value={selected.coverRadiusM ?? o.coverRadiusM}
                apply={(r) => store.setCoverRadius(selected.id, r)}
                reset={() => store.setCoverRadius(selected.id, null)}
              />
            )}
            <Help kind="cover" />
          </fieldset>
          <fieldset>
            <legend>{t.territory}</legend>
            {check('territory', t.territory)}
            {check('includeGk', t.gk)}
            <Help kind="territory" />
          </fieldset>
          <fieldset>
            <legend>{t.zones}</legend>
            <label>
              {t.zones}
              <select
                aria-label={t.zones}
                value={o.zones}
                onChange={(e) =>
                  store.setOverlays({
                    zones: e.target.value as OverlayOptions['zones'],
                  })
                }
              >
                {(Object.keys(t.zoneChoices) as OverlayOptions['zones'][]).map(
                  (v) => (
                    <option key={v} value={v}>
                      {t.zoneChoices[v]}
                    </option>
                  ),
                )}
              </select>
            </label>
            <Help kind="zones" />
          </fieldset>
          <fieldset>
            <legend>{t.labels}</legend>
            {check('labels', t.labels)}
            <label>
              {t.labelMode}
              <select
                aria-label={t.labelMode}
                value={o.labelMode}
                onChange={(e) => {
                  if (
                    e.target.value === 'NUMBER' ||
                    e.target.value === 'POSITION'
                  )
                    store.setOverlays({ labelMode: e.target.value });
                }}
              >
                <option value="NUMBER">{t.labelModes.NUMBER}</option>
                <option value="POSITION">{t.labelModes.POSITION}</option>
              </select>
            </label>
            <p>{t.positionNote}</p>
            {check('awayTeam', t.away)}
            <label className="overlay-check">
              <input
                type="checkbox"
                checked={state.drawing.visible}
                onChange={(e) =>
                  store.setDrawing({ visible: e.target.checked })
                }
              />
              {t.ink}
            </label>
          </fieldset>
        </div>
        <div className="board-settings-close">
          <IconButton
            icon="close"
            label={t.close}
            onClick={() => dialog.current?.close()}
          />
        </div>
      </dialog>
    </>
  );
}
export function OverlayStatus({ store }: { store: BoardStore }) {
  const s = useSyncExternalStore(store.subscribe, store.getSnapshot),
    o = s.overlays;
  if (!offsideAvailable(s.pitch) || (!o.offsideLine && !o.highlightOffside))
    return null;
  const lines = shownOffsideLines(
    offsideLines(s.pieces, s.pitch, s.homeAttacksRight, includeOutsidePlayers),
    o.offsideTarget,
  );
  const names = (ids: readonly string[]) =>
    ids
      .map((id) => s.pieces.find((p) => p.id === id))
      .filter((p): p is BoardPiece => !!p)
      .map((p) => pieceLabel(p))
      .join('、');
  return (
    <aside className="offside-status" aria-label={t.status}>
      <div>
        {lines.map((line) => (
          <p key={line.defendingTeam}>
            {t.lineNames[line.defendingTeam]}{' '}
            <output aria-label={t.distanceLabels[line.defendingTeam]}>
              {line.distanceM.toFixed(1)}
            </output>{' '}
            m{' '}
            {o.highlightOffside && (
              <span>
                {' / ' +
                  t.positions +
                  '：' +
                  (names(line.offsideIds) || t.none)}
              </span>
            )}
          </p>
        ))}
      </div>
      <p>{t.reminder}</p>
    </aside>
  );
}
