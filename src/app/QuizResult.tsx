import { reasons } from '../domain/quiz/evaluate';
import { defendReasons } from '../domain/quiz/defend';
import type { AnyGraded, QuizScore } from '../domain/quiz/score';
import { isDefendEval } from '../domain/quiz/score';
import type { Point } from '../domain/board/model';
import { quizJa as t } from '../i18n/quiz-ja';

export const altLetters = ['A', 'B', 'C'] as const;
// どの選択肢をグラウンドに強く出すか。-1 は「きみの こたえ」。
export type Selected = number;

type FactorKey = keyof typeof t.factors;

// 種類（パス・まもる）による違いを、画面に出す形にそろえる。
function view(e: AnyGraded, from: Point) {
  if (isDefendEval(e)) {
    const r = defendReasons(e);
    return {
      factors: [
        ['cut', e.cut],
        ['quick', e.quick],
        ['cover', e.cover],
      ] as [FactorKey, number][],
      good: r.strengths.map((s) => t.defendStrengths[s]),
      bad: r.weaknesses.map((w) => t.defendWeaknesses[w]),
      tag: t.moved(Math.hypot(e.to.x - from.x, e.to.y - from.y)),
    };
  }
  const r = reasons(e);
  return {
    factors: [
      ['safety', e.safety],
      ['progress', e.progress],
      ['room', e.room],
      // とられたときの きけん は、高いほど よい「あんしん」にして見せる。
      ['secure', 1 - Math.min(1, e.risk * 2)],
    ] as [FactorKey, number][],
    good: r.strengths.map((s) => t.strengths[s]),
    bad: r.weaknesses.map((w) => t.weaknesses[w]),
    tag: (e.through ? t.through : t.feet) + (e.loft ? '・' + t.loftTag : ''),
  };
}

const explain = (e: AnyGraded, from: Point) => {
  const v = view(e, from);
  return t.explain(e.rating, v.good, v.bad);
};
const near = (a: { to: Point }, b: { to: Point }) =>
  Math.hypot(a.to.x - b.to.x, a.to.y - b.to.y) < 1.5;

function Factors({ e, from }: { e: AnyGraded; from: Point }) {
  return (
    <ul className="quiz-factors">
      {view(e, from).factors.map(([key, value]) => (
        <li key={key}>
          <span>{t.factors[key]}</span>
          <meter min={0} max={1} value={value} aria-label={t.factors[key]} />
        </li>
      ))}
    </ul>
  );
}

// 採点つきの問題（パスを だす・うける、まもる）の結果：評価・理由・ほかの こたえ・大人向けの点数。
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
  const { answer, alternatives, from } = score;
  const shown: AnyGraded | undefined =
    selected >= 0 ? alternatives[selected] : answer;
  const same = alternatives.findIndex((a) => near(a, answer));
  return (
    <div className="quiz-result">
      <p className={'quiz-explain quiz-rating-' + answer.rating.toLowerCase()}>
        <strong>{t.rating[answer.rating].mark}</strong> {explain(answer, from)}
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
              {explain(shown, from)}
            </p>
          )}
        </div>
      )}
      <Factors e={shown ?? answer} from={from} />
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
                e: a as AnyGraded,
              })),
            ].map(({ label, e }) => {
              const v = view(e, from);
              return (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{t.points(e.points)}</td>
                  <td>
                    {v.factors
                      .map(([k, n]) => t.factors[k] + ' ' + Math.round(n * 100))
                      .join('・')}
                  </td>
                  <td>{v.tag}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>{isDefendEval(answer) ? t.adultNoteDefend : t.adultNote}</p>
      </details>
    </div>
  );
}
