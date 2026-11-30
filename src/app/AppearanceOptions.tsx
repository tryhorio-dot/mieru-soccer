import { useSyncExternalStore } from 'react';
import type { BoardStore } from '../board/store';
import { workspaceJa as t } from '../i18n/workspace-ja';
export function AppearanceOptions({ store }: { store: BoardStore }) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return (
    <fieldset>
      <legend>{t.appearance}</legend>
      <label>
        {t.size}
        <select
          aria-label={t.size}
          value={state.appearance.size}
          onChange={(e) => {
            const size = e.target.value;
            if (size === 'S' || size === 'M' || size === 'L')
              store.setAppearance({ size });
          }}
        >
          {(['S', 'M', 'L'] as const).map((size) => (
            <option key={size} value={size}>
              {t.sizes[size]}
            </option>
          ))}
        </select>
      </label>
      <div className="appearance-colors">
        {(
          ['homeColor', 'awayColor', 'homeGkColor', 'awayGkColor'] as const
        ).map((key) => (
          <label key={key}>
            {t[key]}
            <input
              type="color"
              aria-label={t[key]}
              value={state.appearance[key]}
              onChange={(e) => store.setAppearance({ [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
