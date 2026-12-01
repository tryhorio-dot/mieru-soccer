import { useState, useSyncExternalStore } from 'react';
import type { BoardStore } from '../board/store';
import type { QuizRule } from '../domain/quiz/quiz';
import { quizTypes, quizzesOfType } from '../domain/quiz/quiz';
import { sampleQuizzes } from '../data/quiz-samples';
import { quizJa as t } from '../i18n/quiz-ja';
import { QuizSession } from './QuizSession';

// もんだいモード：種類を選び、問題を選んで解く。
// ボードの状態は表示の土台として読むだけで、書き込まない（取り消しの履歴や保存は変わらない）。
export function QuizPage({ store }: { store: BoardStore }) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [type, setType] = useState<QuizRule['type'] | null>(null);
  const [index, setIndex] = useState<number | null>(null);
  const list = type ? quizzesOfType(type, state.quizzes, sampleQuizzes) : [];
  const current = index === null ? undefined : list[index];

  if (type && current)
    return (
      <section
        className="quiz-page quiz-playing-page"
        aria-labelledby="quiz-mode-title"
      >
        <h1 className="visually-hidden" id="quiz-mode-title">
          {t.mode.title + '：' + t.categories[type].name}
        </h1>
        <QuizSession
          key={current.quiz.id}
          base={state}
          quiz={current.quiz}
          backLabel={t.mode.list}
          onBack={() => setIndex(null)}
          onNext={
            index !== null && index + 1 < list.length
              ? () => setIndex(index + 1)
              : undefined
          }
        />
      </section>
    );

  if (type)
    return (
      <section className="quiz-page" aria-labelledby="quiz-mode-title">
        <div className="quiz-page-heading">
          <button className="secondary" onClick={() => setType(null)}>
            {t.mode.back}
          </button>
          <h1 id="quiz-mode-title">{t.categories[type].name}</h1>
        </div>
        <p className="quiz-page-lead">{t.categories[type].detail}</p>
        {list.length === 0 ? (
          <p>{t.mode.empty}</p>
        ) : (
          <ol className="quiz-pick-list">
            {list.map(({ quiz, own }, i) => (
              <li key={quiz.id}>
                <button
                  className="quiz-pick"
                  onClick={() => setIndex(i)}
                  aria-label={t.mode.number(i + 1) + '：' + quiz.question}
                >
                  <strong>{t.mode.number(i + 1)}</strong>
                  <span>{quiz.question}</span>
                  {own && <small>{t.mode.own}</small>}
                </button>
              </li>
            ))}
          </ol>
        )}
        <p className="quiz-page-note">{t.mode.makeHint}</p>
      </section>
    );

  return (
    <section className="quiz-page" aria-labelledby="quiz-mode-title">
      <h1 id="quiz-mode-title">{t.mode.choose}</h1>
      <ul className="quiz-category-grid">
        {quizTypes.map((id) => {
          const count = quizzesOfType(id, state.quizzes, sampleQuizzes).length;
          return (
            <li key={id}>
              <button
                className={'quiz-category quiz-category-' + id.toLowerCase()}
                onClick={() => {
                  setType(id);
                  setIndex(null);
                }}
              >
                <strong>{t.categories[id].name}</strong>
                <span>{t.categories[id].detail}</span>
                <small>{t.mode.count(count)}</small>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="quiz-page-note">{t.mode.makeHint}</p>
    </section>
  );
}
