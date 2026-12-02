import { useEffect, useSyncExternalStore } from 'react';
import { nextProgress, unlockedLevel } from '../domain/progress/progress';
import { minCount } from '../domain/progress/progress';
import { quizJa } from '../i18n/quiz-ja';
import {
  getProgress,
  loadProgress,
  setUnlockAll,
  subscribeProgress,
} from './progress-store';

const t = quizJa.progress;

// ティキタカのレベルの進みぐあい。子どもには点数ではなく、5つの点で見せる。
export function ProgressPanel() {
  useEffect(() => {
    void loadProgress();
  }, []);
  const { results, unlockAll } = useSyncExternalStore(
    subscribeProgress,
    getProgress,
  );
  const level = unlockedLevel(results, unlockAll);
  const next = nextProgress(results, unlockAll);
  return (
    <section className="progress-panel" aria-labelledby="progress-title">
      <h2 id="progress-title">{t.title}</h2>
      <p className="progress-now" data-level={level}>
        {next ? t.now(level) : t.all}
      </p>
      {next && (
        <>
          <p>{t.next(next.level)}</p>
          <ul className="progress-items">
            {next.items.map((item) => (
              <li key={item.skill} data-skill={item.skill}>
                <span className="progress-skill">{t.skills[item.skill]}</span>
                <span
                  className="progress-dots"
                  role="img"
                  aria-label={item.dots + ' / 5'}
                >
                  {'●'.repeat(item.dots) + '○'.repeat(5 - item.dots)}
                </span>
                <span className="progress-hint">
                  {item.done
                    ? t.done
                    : item.rate === null
                      ? t.solveMore(minCount - item.count)
                      : t.moreGreat}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <details className="progress-adult">
        <summary>{t.adult}</summary>
        <label>
          <input
            type="checkbox"
            checked={unlockAll}
            onChange={(e) => setUnlockAll(e.target.checked)}
          />
          {t.unlockAll}
        </label>
        <p>{t.note}</p>
      </details>
    </section>
  );
}
