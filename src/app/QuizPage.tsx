import { useMemo, useState, useSyncExternalStore } from 'react';
import type { BoardStore } from '../board/store';
import type { FormatId } from '../domain/board/model';
import type { Quiz, QuizRule } from '../domain/quiz/quiz';
import { quizTypes } from '../domain/quiz/quiz';
import { canGenerate, generateQuiz } from '../domain/quiz/generate';
import { quizFormatIds, quizSetup } from '../data/quiz-setup';
import { boardJa } from '../i18n/board-ja';
import { quizJa as t, quizText } from '../i18n/quiz-ja';
import { QuizSession } from './QuizSession';
import { ProgressPanel } from './ProgressPanel';
import { recordResult } from './progress-store';
import { skillOf } from '../domain/progress/progress';
import type { Points } from '../domain/progress/progress';

// 最初の答えの点を、その問題の構成要素の記録に足す。
const record = (type: QuizRule['type']) => (points: Points) =>
  recordResult({ skill: skillOf(type), points, at: Date.now() });

type QuizFormatId = (typeof quizFormatIds)[number];
const newSeed = () => Math.floor(Math.random() * 2 ** 31);
// 作れなかった seed は飛ばして、次の seed で作る。
function makeQuiz(
  type: QuizRule['type'],
  formatId: QuizFormatId,
  seed: number,
): { quiz: Quiz; seed: number } | null {
  const setup = quizSetup(formatId);
  for (let i = 0; i < 5; i++) {
    const quiz = generateQuiz(type, setup, seed + i, quizText);
    if (quiz) return { quiz, seed: seed + i };
  }
  return null;
}

type Play =
  | { kind: 'generated'; type: QuizRule['type']; seed: number }
  | { kind: 'own'; index: number };

// もんだいモード：人数制と種類を選ぶと、その人数制の場面から問題をその場で作る。
// ボードの状態は表示の土台として読むだけで、書き込まない（取り消しの履歴や保存は変わらない）。
export function QuizPage({ store }: { store: BoardStore }) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [formatId, setFormatId] = useState<QuizFormatId>(
    () => quizFormatIds.find((id: FormatId) => id === state.formatId) ?? 'F8',
  );
  const [play, setPlay] = useState<Play | null>(null);
  const generated = useMemo(
    () =>
      play?.kind === 'generated'
        ? makeQuiz(play.type, formatId, play.seed)
        : null,
    [play, formatId],
  );
  const own = play?.kind === 'own' ? state.quizzes[play.index] : undefined;
  const pitch = quizSetup(formatId).pitch;

  if (play?.kind === 'generated' && generated)
    return (
      <section
        className="quiz-page quiz-playing-page"
        aria-labelledby="quiz-mode-title"
        data-seed={generated.seed}
        data-format={formatId}
        data-type={play.type}
      >
        <h1 className="visually-hidden" id="quiz-mode-title">
          {t.mode.title +
            '：' +
            boardJa.formats[formatId] +
            '・' +
            t.categories[play.type].name}
        </h1>
        <QuizSession
          key={generated.quiz.id}
          base={state}
          quiz={generated.quiz}
          backLabel={t.mode.back}
          onBack={() => setPlay(null)}
          onNext={() =>
            setPlay({ kind: 'generated', type: play.type, seed: newSeed() })
          }
          onResult={record(play.type)}
        />
      </section>
    );

  if (play?.kind === 'own' && own)
    return (
      <section
        className="quiz-page quiz-playing-page"
        aria-labelledby="quiz-mode-title"
      >
        <h1 className="visually-hidden" id="quiz-mode-title">
          {t.mode.title + '：' + t.mode.own}
        </h1>
        <QuizSession
          key={own.id}
          base={state}
          quiz={own}
          backLabel={t.mode.back}
          onBack={() => setPlay(null)}
          onNext={
            play.index + 1 < state.quizzes.length
              ? () => setPlay({ kind: 'own', index: play.index + 1 })
              : undefined
          }
          onResult={record(own.rule.type)}
        />
      </section>
    );

  return (
    <section className="quiz-page" aria-labelledby="quiz-mode-title">
      <div className="quiz-page-heading">
        <h1 id="quiz-mode-title">{t.mode.choose}</h1>
        <label className="quiz-format">
          <span>{boardJa.formatLabel}</span>
          <select
            aria-label={boardJa.formatLabel}
            value={formatId}
            onChange={(event) => {
              const id = quizFormatIds.find((f) => f === event.target.value);
              if (id) setFormatId(id);
            }}
          >
            {quizFormatIds.map((id) => (
              <option key={id} value={id}>
                {boardJa.formats[id]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {play?.kind === 'generated' && !generated && (
        <p role="alert">{t.mode.failed}</p>
      )}
      <ul className="quiz-category-grid">
        {quizTypes.map((id) => {
          const available = canGenerate(id, pitch);
          return (
            <li key={id}>
              <button
                className={'quiz-category quiz-category-' + id.toLowerCase()}
                disabled={!available}
                onClick={() =>
                  setPlay({ kind: 'generated', type: id, seed: newSeed() })
                }
              >
                <strong>{t.categories[id].name}</strong>
                <span>
                  {available ? t.categories[id].detail : t.mode.noOffside}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {/* 種類のカードを先に見せ、レベルの進みぐあいは その下に出す。 */}
      <ProgressPanel />
      {state.quizzes.length > 0 && (
        <>
          <h2 className="quiz-own-title">{t.mode.own}</h2>
          <ol className="quiz-pick-list">
            {state.quizzes.map((quiz, index) => (
              <li key={quiz.id}>
                <button
                  className="quiz-pick"
                  onClick={() => setPlay({ kind: 'own', index })}
                >
                  <strong>{t.categories[quiz.rule.type].name}</strong>
                  <span>{quiz.question}</span>
                  <small>{boardJa.formats[quiz.scene.pitch.id]}</small>
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="quiz-page-note">{t.mode.makeHint}</p>
    </section>
  );
}
