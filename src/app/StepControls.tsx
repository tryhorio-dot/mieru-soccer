import { useSyncExternalStore } from 'react';
import type { BoardStore } from '../board/store';
import type { Playback } from '../board/playback/playback';
import type { PlaybackSettings } from '../domain/board/steps';
import { stepsJa as t } from '../i18n/steps-ja';
import { IconButton } from '../ui/Icon';
export function StepControls({
  store,
  playback,
  presenting,
  present,
}: {
  store: BoardStore;
  playback: Playback;
  presenting: boolean;
  present: () => void;
}) {
  const s = useSyncExternalStore(store.subscribe, store.getSnapshot),
    runtime = useSyncExternalStore(playback.subscribe, playback.getSnapshot),
    busy = runtime.playing || runtime.paused,
    index = busy
      ? runtime.index
      : s.steps.findIndex((step) => step.id === s.activeStepId);
  return (
    <section className="step-controls" aria-label={t.title}>
      {!presenting && (
        <div className="step-list" role="group" aria-label={t.title}>
          {s.steps.map((step, i) => (
            <button
              type="button"
              key={step.id}
              aria-label={t.step + (i + 1)}
              aria-pressed={index === i}
              onClick={() => playback.seek(step.id)}
            >
              {i + 1}
            </button>
          ))}
          <IconButton
            icon="add"
            label={t.add}
            disabled={busy || s.steps.length >= 300}
            onClick={() => store.duplicateStep()}
          />
        </div>
      )}
      <div className="step-actions">
        <IconButton
          icon="previous"
          label={t.previous}
          disabled={index === 0}
          onClick={() => playback.seek(s.steps[index - 1].id)}
        />
        <IconButton
          icon={runtime.playing ? 'pause' : 'play'}
          label={runtime.playing ? t.pause : t.play}
          disabled={s.steps.length < 2}
          aria-pressed={runtime.playing}
          onClick={() => (runtime.playing ? playback.pause() : playback.play())}
        />
        {busy && (
          <IconButton
            icon="stop"
            label={t.stop}
            onClick={() => playback.stop()}
          />
        )}
        <IconButton
          icon="next"
          label={t.next}
          disabled={index === s.steps.length - 1}
          onClick={() => playback.seek(s.steps[index + 1].id)}
        />
        <output aria-live="polite">
          {t.step + (index + 1)} / {s.steps.length}
        </output>
        {!presenting && (
          <>
            <label>
              {t.speed}
              <select
                aria-label={t.speed}
                value={s.playback.speed}
                onChange={(e) =>
                  store.setPlayback({
                    speed: e.target.value as PlaybackSettings['speed'],
                  })
                }
              >
                {(Object.keys(t.speeds) as PlaybackSettings['speed'][]).map(
                  (speed) => (
                    <option key={speed} value={speed}>
                      {t.speeds[speed]}
                    </option>
                  ),
                )}
              </select>
            </label>
            <IconButton
              icon="repeat"
              label={t.loop}
              aria-pressed={s.playback.loop}
              onClick={() => store.setPlayback({ loop: !s.playback.loop })}
            />
            <IconButton
              icon="ghost"
              label={t.onion}
              aria-pressed={s.playback.onionSkin}
              onClick={() =>
                store.setPlayback({ onionSkin: !s.playback.onionSkin })
              }
            />
            <IconButton
              icon="stepEarlier"
              label={t.earlier}
              disabled={busy || index === 0}
              onClick={() => store.reorderStep(-1)}
            />
            <IconButton
              icon="stepLater"
              label={t.later}
              disabled={busy || index === s.steps.length - 1}
              onClick={() => store.reorderStep(1)}
            />
            <IconButton
              icon="stepDelete"
              label={t.remove}
              disabled={busy || s.steps.length === 1}
              onClick={() => {
                if (window.confirm(t.removeConfirm)) store.removeStep();
              }}
            />
          </>
        )}
        <IconButton
          icon={presenting ? 'close' : 'present'}
          label={presenting ? t.exit : t.present}
          aria-pressed={presenting}
          onClick={present}
        />
      </div>
    </section>
  );
}
