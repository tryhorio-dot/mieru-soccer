import { useRef, useState, useSyncExternalStore } from 'react';
import type { BoardStore } from '../board/store';
import type { Quiz, QuizRule } from '../domain/quiz/quiz';
import { quizScene, validQuiz } from '../domain/quiz/quiz';
import { onPitch } from '../domain/board/overlays';
import { pieceLabel, boardJa } from '../i18n/board-ja';
import { quizJa as t } from '../i18n/quiz-ja';
import { QuizSession } from './QuizSession';
import { IconButton } from '../ui/Icon';
function selection(
  rule: QuizRule,
  key: 'ownerId' | 'targetId' | 'playerId',
): string {
  if (key === 'playerId' && 'playerId' in rule) return rule.playerId;
  if (key === 'ownerId' && 'ownerId' in rule) return rule.ownerId;
  return key === 'targetId' && rule.type === 'BLOCK_LANE' ? rule.targetId : '';
}
export function QuizControls({ store }: { store: BoardStore }) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<Quiz | null>(null);
  const [playing, setPlaying] = useState<Quiz | null>(null);
  const start = (q: Quiz) => {
    setDraft(null);
    setPlaying(q);
  };
  const beginDraft = () => {
    setPlaying(null);
    const scene = quizScene(state);
    const home = scene.pieces.filter(
      (p) => p.teamId === 'HOME' && onPitch(p, scene.pitch),
    );
    setDraft({
      id: crypto.randomUUID(),
      question: t.types.PASS_RECEIVE,
      hint: t.hints.PASS_RECEIVE,
      scene,
      rule: {
        type: 'PASS_RECEIVE',
        ownerId: home[0]?.id ?? '',
        playerId: home[1]?.id ?? '',
      },
    });
  };
  const save = (trial: boolean) => {
    if (!draft || !validQuiz(draft)) return;
    const exists = state.quizzes.some((q) => q.id === draft.id);
    store.setQuizzes(
      exists
        ? state.quizzes.map((q) => (q.id === draft.id ? draft : q))
        : [...state.quizzes, draft],
    );
    if (trial) start(draft);
    else setDraft(null);
  };
  return (
    <div className="quiz-controls">
      <IconButton
        icon="quiz"
        label={t.manage}
        aria-haspopup="dialog"
        onClick={() => {
          setDraft(null);
          setPlaying(null);
          dialog.current?.showModal();
        }}
      />
      <dialog
        ref={dialog}
        className={
          'board-settings quiz-dialog' + (playing ? ' quiz-playing' : '')
        }
        aria-labelledby="quiz-title"
        onKeyDown={(event) => event.stopPropagation()}
        onClose={() => {
          setDraft(null);
          setPlaying(null);
        }}
      >
        <div className="board-settings-heading">
          <h2 id="quiz-title">{t.title}</h2>
          <IconButton
            icon="close"
            label={t.close}
            onClick={() => dialog.current?.close()}
          />
        </div>
        {playing ? (
          <QuizSession
            key={playing.id}
            base={state}
            quiz={playing}
            backLabel={t.list}
            onBack={() => setPlaying(null)}
          />
        ) : draft ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save(false);
            }}
          >
            <p>{t.capture}</p>
            <label>
              {t.kind}
              <select
                aria-label={t.kind}
                value={draft.rule.type}
                onChange={(e) => {
                  const type = e.target.value as QuizRule['type'];
                  const players = draft.scene.pieces.filter(
                    (p) => p.kind === 'PLAYER' && onPitch(p, draft.scene.pitch),
                  );
                  const home = players.filter((p) => p.teamId === 'HOME'),
                    away = players.filter((p) => p.teamId === 'AWAY');
                  const rule: QuizRule =
                    type === 'FIND_SPACE'
                      ? { type, teamId: 'HOME', minDistanceM: 5 }
                      : type === 'IS_OFFSIDE'
                        ? { type, playerId: home[1]?.id ?? '' }
                        : type === 'BLOCK_LANE'
                          ? {
                              type,
                              ownerId: away[0]?.id ?? '',
                              targetId: away[1]?.id ?? '',
                              playerId: home[1]?.id ?? '',
                            }
                          : type === 'OFFSIDE_PASS'
                            ? {
                                type,
                                ownerId: home[0]?.id ?? '',
                                playerId: home[1]?.id ?? '',
                                to: {
                                  x: draft.scene.pitch.lengthM / 2,
                                  y: draft.scene.pitch.widthM / 2,
                                },
                                loft: false,
                              }
                            : {
                                type,
                                ownerId: home[0]?.id ?? '',
                                playerId: home[1]?.id ?? '',
                              };
                  setDraft({
                    ...draft,
                    rule,
                    question: t.types[type],
                    hint: t.hints[type],
                  });
                }}
              >
                {/* パスを だす・まもる（採点つき）は、まだフリーボードでは作れない（もんだいモードの自動の問題だけ）。 */}
                {Object.entries(t.types)
                  .filter(
                    ([id]) =>
                      id !== 'PASS_GIVE' &&
                      id !== 'DEFEND' &&
                      id !== 'OFFSIDE_PASS' &&
                      id !== 'RUN_SPACE',
                  )
                  .map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              {t.question}
              <input
                required
                maxLength={200}
                value={draft.question}
                onChange={(e) =>
                  setDraft({ ...draft, question: e.target.value })
                }
              />
            </label>
            <label>
              {t.hint}
              <input
                required
                maxLength={200}
                value={draft.hint}
                onChange={(e) => setDraft({ ...draft, hint: e.target.value })}
              />
            </label>
            {draft.rule.type === 'FIND_SPACE' ? (
              <>
                <label>
                  {t.team}
                  <select
                    aria-label={t.team}
                    value={draft.rule.teamId}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        rule: {
                          type: 'FIND_SPACE',
                          minDistanceM:
                            draft.rule.type === 'FIND_SPACE'
                              ? draft.rule.minDistanceM
                              : 5,
                          teamId: e.target.value === 'HOME' ? 'HOME' : 'AWAY',
                        },
                      })
                    }
                  >
                    <option value="HOME">{boardJa.home}</option>
                    <option value="AWAY">{boardJa.away}</option>
                  </select>
                </label>
                <label>
                  {t.distance}
                  <input
                    required
                    type="number"
                    min="0.1"
                    max="1000"
                    step="0.1"
                    value={draft.rule.minDistanceM}
                    onChange={(e) => {
                      if (draft.rule.type === 'FIND_SPACE')
                        setDraft({
                          ...draft,
                          rule: {
                            ...draft.rule,
                            minDistanceM: Number(e.target.value),
                          },
                        });
                    }}
                  />
                </label>
              </>
            ) : (
              <>
                {(['ownerId', 'targetId', 'playerId'] as const)
                  .filter((key) => key in draft.rule)
                  .map((key) => (
                    <label key={key}>
                      {key === 'ownerId'
                        ? t.owner
                        : key === 'targetId'
                          ? t.target
                          : t.player}
                      <select
                        aria-label={
                          key === 'ownerId'
                            ? t.owner
                            : key === 'targetId'
                              ? t.target
                              : t.player
                        }
                        value={selection(draft.rule, key)}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            rule: { ...draft.rule, [key]: e.target.value },
                          })
                        }
                      >
                        {draft.scene.pieces
                          .filter(
                            (p) =>
                              p.kind === 'PLAYER' &&
                              onPitch(p, draft.scene.pitch),
                          )
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {pieceLabel(p, 'NUMBER')}
                            </option>
                          ))}
                      </select>
                    </label>
                  ))}
              </>
            )}
            {!validQuiz(draft) && <p role="alert">{t.invalid}</p>}
            <div className="quiz-actions">
              <button type="submit" disabled={!validQuiz(draft)}>
                {t.save}
              </button>
              <button
                type="button"
                disabled={!validQuiz(draft)}
                onClick={() => save(true)}
              >
                {t.trial}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setDraft(null)}
              >
                {t.list}
              </button>
            </div>
          </form>
        ) : (
          <>
            <p>{t.makerNote}</p>
            <button onClick={beginDraft} disabled={state.quizzes.length >= 300}>
              {t.create}
            </button>
            <p>{t.capture}</p>
            {state.quizzes.length === 0 && <p>{t.empty}</p>}
            <ul className="quiz-list">
              {state.quizzes.map((q) => (
                <li key={q.id}>
                  <span>{q.question}</span>
                  <div className="quiz-actions">
                    <button onClick={() => start(q)}>{t.trialStart}</button>
                    <IconButton
                      icon="edit"
                      label={t.edit}
                      onClick={() => setDraft(structuredClone(q))}
                    />
                    <IconButton
                      icon="delete"
                      label={t.remove}
                      onClick={() => {
                        if (window.confirm(t.removeConfirm))
                          store.setQuizzes(
                            state.quizzes.filter((own) => own.id !== q.id),
                          );
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </dialog>
    </div>
  );
}
