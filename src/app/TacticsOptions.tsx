import { useSyncExternalStore } from 'react';
import type { BoardStore } from '../board/store';
import { onPitch } from '../domain/board/overlays';
import { ballOwner } from '../domain/board/pass-lanes';
import { pieceLabel } from '../i18n/board-ja';
import { tacticsJa as t } from '../i18n/tactics-ja';
import { IconButton } from '../ui/Icon';
export function TacticsOptions({ store }: { store: BoardStore }) {
  const s = useSyncExternalStore(store.subscribe, store.getSnapshot),
    o = s.overlays;
  const owner = ballOwner(s.pieces, s.pitch, o.ownerId);
  return (
    <>
      <fieldset>
        <legend>{t.pass}</legend>
        <label className="overlay-check">
          <input
            type="checkbox"
            checked={o.passLanes}
            onChange={(e) => store.setOverlays({ passLanes: e.target.checked })}
          />
          {t.pass}
        </label>
        <label>
          {t.owner}
          <select
            aria-label={t.owner}
            value={o.ownerId ?? ''}
            onChange={(e) =>
              store.setOverlays({ ownerId: e.target.value || null })
            }
          >
            <option value="">{t.autoOwner}</option>
            {s.pieces
              .filter((p) => p.kind === 'PLAYER' && onPitch(p, s.pitch))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {pieceLabel(p, o.labelMode)}
                </option>
              ))}
          </select>
        </label>
        {owner ? <p>{pieceLabel(owner, o.labelMode)}</p> : <p>{t.noOwner}</p>}
        <details className="overlay-more">
          <summary>{t.more}</summary>
          <form
            key={[o.laneWidthM, o.laneGrowth, o.maxPassM].join('-')}
            onSubmit={(e) => {
              e.preventDefault();
              const values = new FormData(e.currentTarget);
              store.setOverlays({
                laneWidthM: Number(values.get('width')),
                laneGrowth: Number(values.get('growth')),
                maxPassM: Number(values.get('max')),
              });
            }}
          >
            <label>
              {t.width}
              <input
                aria-label={t.width}
                type="number"
                name="width"
                min="0.1"
                max="10"
                step="any"
                required
                defaultValue={o.laneWidthM}
              />
            </label>
            <label>
              {t.growth}
              <input
                aria-label={t.growth}
                type="number"
                name="growth"
                min="0"
                max="1"
                step="any"
                required
                defaultValue={o.laneGrowth}
              />
            </label>
            <label>
              {t.max}
              <input
                aria-label={t.max}
                type="number"
                name="max"
                min="1"
                max="1000"
                step="any"
                required
                defaultValue={o.maxPassM}
              />
            </label>
            <IconButton icon="check" type="submit" label={t.apply} />
          </form>
        </details>
        <p>{t.passHint}</p>
        <p className="pass-legend">
          <span>━━ {t.statuses.OPEN}</span>
          <span>┄┄ {t.statuses.RISK}</span>
          <span>┈┈ {t.statuses.BLOCKED}</span>
        </p>
      </fieldset>
      <fieldset>
        <legend>{t.distance}</legend>
        <label className="overlay-check">
          <input
            type="checkbox"
            checked={o.setPieceDistance}
            disabled={s.pitch.freeKickDistanceM === undefined}
            onChange={(e) =>
              store.setOverlays({ setPieceDistance: e.target.checked })
            }
          />
          {t.distance}
        </label>
        {s.pitch.freeKickDistanceM === undefined ? (
          <p>{t.distanceMissing}</p>
        ) : (
          <p>{s.pitch.freeKickDistanceM} m</p>
        )}
        {s.pitch.id === 'F5S' && (
          <form
            key={s.pitch.freeKickDistanceM}
            onSubmit={(e) => {
              e.preventDefault();
              const value = Number(new FormData(e.currentTarget).get('radius'));
              if (Number.isFinite(value) && value >= 0.1 && value <= 100)
                store.setPitch({ ...s.pitch, freeKickDistanceM: value });
            }}
          >
            <label>
              {t.customDistance}
              <input
                aria-label={t.customDistance}
                type="number"
                name="radius"
                min="0.1"
                max="100"
                step="any"
                required
                defaultValue={s.pitch.freeKickDistanceM ?? ''}
              />
            </label>
            <IconButton icon="check" type="submit" label={t.apply} />
          </form>
        )}
        <p>{t.distanceHint}</p>
        <p>{t.ruleNote}</p>
      </fieldset>
    </>
  );
}
