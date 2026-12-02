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
      {/* フリーボードは コマが標準。ドット絵の選手（もんだい・ティキタカと同じ）にも切りかえられる。 */}
      <label>
        {t.players}
        <select
          aria-label={t.players}
          value={state.appearance.players ?? 'TOKEN'}
          onChange={(e) => {
            const players = e.target.value;
            if (players === 'TOKEN' || players === 'PIXEL')
              store.setAppearance({ players });
          }}
        >
          {(['TOKEN', 'PIXEL'] as const).map((p) => (
            <option key={p} value={p}>
              {t.playerStyles[p]}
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
