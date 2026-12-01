import type { Graded, PassEval } from '../domain/quiz/evaluate';
import { reasons } from '../domain/quiz/evaluate';
import type { QuizScore } from '../domain/quiz/score';
import { quizJa as t } from '../i18n/quiz-ja';

export const altLetters = ['A', 'B', 'C'] as const;
// どの選択肢をグラウンドに強く出すか。-1 は「きみの こたえ」。
export type Selected = number;

const explain = (e: Graded) => {
  const r = reasons(e);
  return t.explain(
    e.rating,
    r.strengths.map((s) => t.strengths[s]),
    r.weaknesses.map((w) => t.weaknesses[w]),
  );
};
const near = (a: PassEval, b: PassEval) =>
  Math.hypot(a.to.x - b.to.x, a.to.y - b.to.y) < 1.5;

function Factors({ e }: { e: PassEval }) {
  return (
    <ul className="quiz-factors">
      {(['safety', 'progress', 'room'] as const).map((key) => (
        <li key={key}>
          <span>{t.factors[key]}</span>
          <meter min={0} max={1} value={e[key]} aria-label={t.factors[key]} />
        </li>
      ))}
    </ul>
  );
}

// 採点つきの問題（パスを だす・うける）の結果：評価・理由・ほかの こたえ・大人向けの点数。
export function QuizResult({
  score,
  selected,
  onSelect,
  heat,
  onHeat,
}: {
  score: QuizScore;
  selected: Selected;
  onSelect: (s: Selected) => void;
  heat: boolean;
  onHeat: (on: boolean) => void;
}) {
  const { answer, alternatives } = score;
  const shown = selected >= 0 ? alternatives[selected] : answer;
  const same = alternatives.findIndex((a) => near(a, answer));
  return (
    <div className="quiz-result">
      <p className={'quiz-explain quiz-rating-' + answer.rating.toLowerCase()}>
        <strong>{t.rating[answer.rating].mark}</strong> {explain(answer)}
      </p>
      {same >= 0 && <p className="quiz-same">{t.sameAs(altLetters[same])}</p>}
      {alternatives.length > 0 && (
        <div className="quiz-alts">
          <p>{t.alternativesTitle}</p>
          <div className="quiz-alt-buttons">
            <button
              className="secondary"
              aria-pressed={selected === -1}
              onClick={() => onSelect(-1)}
            >
              {t.yours} {t.rating[answer.rating].mark}
            </button>
            {alternatives.map((a, i) => (
              <button
                key={a.kind}
                className="secondary"
                aria-pressed={selected === i}
                onClick={() => onSelect(i)}
              >
                {altLetters[i]} {t.alternative[a.kind]}{' '}
                {t.rating[a.rating].mark}
              </button>
            ))}
          </div>
          {selected >= 0 && shown && (
            <p className="quiz-alt-explain">
              {altLetters[selected]}：{t.rating[shown.rating].mark}{' '}
              {explain(shown)}
            </p>
          )}
        </div>
      )}
      <Factors e={shown ?? answer} />
      {score.heat && (
        <label className="quiz-heat-toggle">
          <input
            type="checkbox"
            checked={heat}
            onChange={(e) => onHeat(e.target.checked)}
          />
          {t.heat}
        </label>
      )}
      <details className="quiz-adult">
        <summary>{t.adult}</summary>
        <table>
          <tbody>
            {[
              { label: t.yours, e: answer },
              ...alternatives.map((a, i) => ({
                label: altLetters[i] + ' ' + t.alternative[a.kind],
                e: a as Graded,
              })),
            ].map(({ label, e }) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{t.points(e.points)}</td>
                <td>
                  {t.factors.safety} {Math.round(e.safety * 100)}・
                  {t.factors.progress} {Math.round(e.progress * 100)}・
                  {t.factors.room} {Math.round(e.room * 100)}
                </td>
                <td>{e.through ? t.through : t.feet}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>{t.adultNote}</p>
      </details>
    </div>
  );
}
