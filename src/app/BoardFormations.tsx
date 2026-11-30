import { useSyncExternalStore } from 'react';
import type { BoardStore } from '../board/store';
import { boardJa as t, formationLabel } from '../i18n/board-ja';

export function BoardFormations({ store }: { store: BoardStore }) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return (
    <section className="board-formations" aria-label={t.formationBar}>
      {(['HOME', 'AWAY'] as const).map((team) => (
        <label key={team} className={'formation-' + team.toLowerCase()}>
          <span>{(team === 'HOME' ? t.home : t.away) + t.teamFormation}</span>
          <select
            aria-label={(team === 'HOME' ? t.home : t.away) + t.teamFormation}
            value={state.formationIds[team]}
            onChange={(e) => store.setFormation(team, e.target.value)}
          >
            {store.choices(team).map((f) => (
              <option key={f.id} value={f.id}>
                {formationLabel(f, state.counts[team])}
              </option>
            ))}
          </select>
        </label>
      ))}
    </section>
  );
}
