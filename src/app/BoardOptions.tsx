import { IconButton } from '../ui/Icon';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { BoardStore } from '../board/store';
import { formats } from '../data/board';
import { captureFormation } from '../domain/board/formations';
import { configurePitch } from '../domain/board/pitch-settings';
import type { LineBase, PitchSettings } from '../domain/board/pitch-settings';
import type { TeamId, PitchView } from '../domain/board/model';
import {
  deleteFormation,
  loadFormations,
  saveFormation,
} from '../storage/formations';
import {
  boardJa as t,
  formationDescription,
  formationLabel,
} from '../i18n/board-ja';
function TeamOptions({
  store,
  team,
  ready,
}: {
  store: BoardStore;
  team: TeamId;
  ready: boolean;
}) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const teamName = team === 'HOME' ? t.home : t.away;
  const [name, setName] = useState(''),
    [status, setStatus] = useState(''),
    [failed, setFailed] = useState(false),
    [busy, setBusy] = useState(false);
  const selected = store.formation(state.formationIds[team]);
  const saved = state.savedFormations.find(
    (formation) => formation.id === state.formationIds[team],
  );
  return (
    <fieldset className="team-options">
      <legend>{teamName}</legend>
      <p className="options-hint">
        {t.includesGk} {t.arrangedNote}
      </p>
      <label>
        {teamName + t.teamCount}
        <select
          aria-label={teamName + t.teamCount}
          value={state.counts[team]}
          onChange={(event) => store.setCount(team, Number(event.target.value))}
        >
          {Array.from({ length: 11 }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {i + 1}
              {t.people}
            </option>
          ))}
        </select>
      </label>
      <label>
        {teamName + t.teamFormation}
        <select
          aria-label={teamName + t.teamFormation}
          value={state.formationIds[team]}
          onChange={(event) => store.setFormation(team, event.target.value)}
        >
          {store.choices(team).map((formation) => (
            <option key={formation.id} value={formation.id}>
              {formationLabel(formation, state.counts[team])}
            </option>
          ))}
        </select>
      </label>
      {selected && (
        <p className="formation-description">
          {formationDescription(selected)}
        </p>
      )}
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy || !ready) return;
          const snapshot = store.getSnapshot();
          const formation = captureFormation(
            'user-' + crypto.randomUUID(),
            name,
            snapshot.pieces,
            team,
            snapshot.pitch,
            snapshot.homeAttacksRight,
          );
          if (!formation) {
            setStatus(t.saveInvalid);
            setFailed(true);
            return;
          }
          setBusy(true);
          setFailed(false);
          setStatus(t.saving);
          try {
            await saveFormation(formation);
            store.addSaved(
              formation,
              team,
              store.getSnapshot().pieces === snapshot.pieces,
            );
            setStatus(t.saved);
            setName('');
          } catch {
            setStatus(t.saveError);
            setFailed(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          {teamName + '：' + t.saveName}
          <input
            aria-label={teamName + '：' + t.saveName}
            required
            disabled={busy}
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <IconButton
          icon="save"
          label={teamName + '：' + t.saveFormation}
          type="submit"
          className="secondary"

          disabled={busy || !ready}
        />
      </form>
      {saved && (
        <IconButton
          icon="delete"
          label={teamName + '：' + t.deleteFormation}
          className="secondary"

          disabled={busy || !ready}
          onClick={async () => {
            if (!window.confirm(t.deleteConfirm)) return;
            setBusy(true);
            setFailed(false);
            try {
              await deleteFormation(saved.id);
              store.removeSaved(saved.id);
              setStatus(t.deleted);
            } catch {
              setStatus(t.saveError);
              setFailed(true);
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
      <p role={failed ? 'alert' : 'status'}>{status}</p>
    </fieldset>
  );
}
function PitchOptions({ store }: { store: BoardStore }) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot),
    pitch = state.pitch;
  const defaultBase: LineBase =
    pitch.lineBase ??
    (pitch.id === 'F5'
      ? 'FUTSAL'
      : pitch.id === 'F11'
        ? 'ELEVEN'
        : ['F7', 'F6', 'F5S', 'F4'].includes(pitch.id)
          ? 'SCALED_EIGHT'
          : 'EIGHT');
  const [draft, setDraft] = useState({
    lengthM: String(pitch.lengthM),
    widthM: String(pitch.widthM),
    goalWidthM: String(pitch.goalWidthM),
    goalHeightM: String(pitch.goalHeightM),
    offsideEnabled: pitch.offsideEnabled,
    lineBase: defaultBase,
  });
  const [message, setMessage] = useState(''),
    [failed, setFailed] = useState(false);

  const baseFor = (base: LineBase) =>
    base === 'FUTSAL'
      ? formats.F5
      : base === 'ELEVEN'
        ? formats.F11
        : formats.F8;
  const fields = [
    ['lengthM', t.length],
    ['widthM', t.width],
    ['goalWidthM', t.goalWidth],
    ['goalHeightM', t.goalHeight],
  ] as const;
  return (
    <fieldset className="pitch-options">
      <legend>{t.pitchSettings}</legend>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const settings: PitchSettings = {
            lengthM: Number(draft.lengthM),
            widthM: Number(draft.widthM),
            goalWidthM: Number(draft.goalWidthM),
            goalHeightM: Number(draft.goalHeightM),
            offsideEnabled: pitch.id === 'F5' ? false : draft.offsideEnabled,
            lineBase: draft.lineBase,
          };
          const next = configurePitch(
            store.getSnapshot().pitch,
            baseFor(draft.lineBase),
            settings,
          );
          if (!next) {
            setMessage(t.pitchInvalid);
            setFailed(true);
            return;
          }
          store.setPitch(next);
          setMessage(t.pitchApplied);
          setFailed(false);
        }}
      >
        <p className="options-hint">{t.pitchNote}</p>
        <label>
          {t.lineBase}
          <select
            aria-label={t.lineBase}
            value={draft.lineBase}
            onChange={(event) => {
              const lineBase = (Object.keys(t.lineBases) as LineBase[]).find(
                (key) => key === event.target.value,
              );
              if (lineBase) {
                const base = baseFor(lineBase);
                setDraft({
                  ...draft,
                  lineBase,
                  goalWidthM: String(base.goalWidthM),
                  goalHeightM: String(base.goalHeightM),
                });
              }
            }}
          >
            {(Object.keys(t.lineBases) as LineBase[]).map((base) => (
              <option key={base} value={base}>
                {t.lineBases[base]}
              </option>
            ))}
          </select>
        </label>
        <div className="pitch-numbers">
          {fields.map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                aria-label={label}
                type="number"
                step="0.01"
                min="0.01"
                required
                value={draft[key]}
                onChange={(event) =>
                  setDraft({ ...draft, [key]: event.target.value })
                }
              />
            </label>
          ))}
        </div>
        {pitch.id === 'F5' ? (
          <p>{t.futsalOffside}</p>
        ) : (
          <label className="option-check">
            <input
              type="checkbox"
              checked={draft.offsideEnabled}
              onChange={(event) =>
                setDraft({ ...draft, offsideEnabled: event.target.checked })
              }
            />
            {t.offsideSetting}
          </label>
        )}
        <IconButton
          icon="check"
          label={t.applyPitch}
          type="submit"
          className="secondary"
        />
        <p role={failed ? 'alert' : 'status'}>{message}</p>
      </form>
      <label>
        {t.viewLabel}
        <select
          aria-label={t.viewLabel}
          value={state.viewMode}
          onChange={(event) => {
            const mode = (Object.keys(t.views) as PitchView[]).find(
              (mode) => mode === event.target.value,
            );
            if (mode) store.setView(mode);
          }}
        >
          {(Object.keys(t.views) as PitchView[]).map((mode) => (
            <option key={mode} value={mode}>
              {t.views[mode]}
            </option>
          ))}
        </select>
      </label>
      <p>
        {t.directionLabel}：
        {state.homeAttacksRight ? t.directionRight : t.directionLeft}
      </p>
      <IconButton
        icon="restart_alt"
        label={t.flip}
        className="secondary"

        onClick={() => store.flipDirection()}
      />
    </fieldset>
  );
}
export function BoardOptions({ store }: { store: BoardStore }) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [ready, setReady] = useState(false),
    [loadStatus, setLoadStatus] = useState('');
  useEffect(() => {
    let mounted = true;
    loadFormations()
      .then((result) => {
        if (mounted) {
          store.setSaved(result.formations);
          setReady(true);
          setLoadStatus(result.skipped ? t.skippedData : '');
        }
      })
      .catch(() => {
        if (mounted) {
          setReady(true);
          setLoadStatus(t.loadError);
        }
      });
    return () => {
      mounted = false;
    };
  }, [store]);
  return (
    <div className="board-options-content">
      {!ready && <p role="status">{t.loading}</p>}
      {loadStatus && <p role="alert">{loadStatus}</p>}
      <div className="teams-options">
        <TeamOptions store={store} team="HOME" ready={ready} />
        <TeamOptions store={store} team="AWAY" ready={ready} />
      </div>
      <PitchOptions key={state.formatId} store={store} />
    </div>
  );
}
