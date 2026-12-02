import type { QuizRule } from '../quiz/quiz';

// もんだいの結果の記録と、ティキタカのレベルの解除。画面やブラウザに依存しない。
// 決めたことは docs/tikitaka-plan.md（3.3・8）と SPEC.md 冒頭「2026-12-02の変更」。

// ティキタカの構成要素（もんだいの種類）。
export type Skill = 'GIVE' | 'RECEIVE' | 'SPACE' | 'OFFSIDE' | 'DEFEND';
export const skills: readonly Skill[] = [
  'GIVE',
  'RECEIVE',
  'SPACE',
  'OFFSIDE',
  'DEFEND',
];

// 問題の種類 → 構成要素。保存済みの古い種類も、同じ構成要素の練習として数える。
export function skillOf(type: QuizRule['type']): Skill {
  switch (type) {
    case 'PASS_GIVE':
      return 'GIVE';
    case 'PASS_RECEIVE':
      return 'RECEIVE';
    case 'RUN_SPACE':
    case 'FIND_SPACE':
      return 'SPACE';
    case 'OFFSIDE_PASS':
    case 'IS_OFFSIDE':
      return 'OFFSIDE';
    case 'DEFEND':
    case 'BLOCK_LANE':
      return 'DEFEND';
  }
}

// 1問の点：◎ 3点・○ 1点・△ 0点。採点のない問題は 正解 3点・まちがい 0点。
export type Points = 0 | 1 | 3;
export function pointsOf(rating: 'GREAT' | 'GOOD' | 'TRY'): Points {
  return rating === 'GREAT' ? 3 : rating === 'GOOD' ? 1 : 0;
}

export interface Result {
  skill: Skill;
  points: Points;
  at: number; // 解いた時刻（ミリ秒）
}

// 割合を見る問題の数（最近の10問）と、判定を始める問題の数（5問）。
export const recentCount = 10;
export const minCount = 5;

// 記録は構成要素ごとに最近の分だけ残す（端末の中で増えつづけないように）。
export function addResult(results: readonly Result[], r: Result): Result[] {
  const next = [...results, r];
  const mine = next.filter((x) => x.skill === r.skill);
  if (mine.length <= recentCount) return next;
  const drop = mine[0];
  return next.filter((x) => x !== drop);
}

export interface SkillRate {
  skill: Skill;
  count: number; // 最近の問題の数（最大 10）
  rate: number | null; // 点の割合（0〜1）。5問に満たないときは null
}
export function skillRate(results: readonly Result[], skill: Skill): SkillRate {
  const recent = results.filter((r) => r.skill === skill).slice(-recentCount);
  const total = recent.reduce((s, r) => s + r.points, 0);
  return {
    skill,
    count: recent.length,
    rate: recent.length >= minCount ? total / (3 * recent.length) : null,
  };
}

// ティキタカのレベル：1手の制限時間（秒。null は なし）と、解除の条件。
export interface Level {
  level: number;
  limitS: number | null;
  need: { skills: readonly Skill[]; rate: number } | null;
}
export const levels: readonly Level[] = [
  { level: 1, limitS: null, need: null },
  { level: 2, limitS: 30, need: { skills: ['GIVE', 'RECEIVE'], rate: 0.6 } },
  {
    level: 3,
    limitS: 20,
    need: { skills: ['GIVE', 'RECEIVE', 'SPACE', 'OFFSIDE'], rate: 0.6 },
  },
  { level: 4, limitS: 12, need: { skills, rate: 0.7 } },
  { level: 5, limitS: 8, need: { skills, rate: 0.8 } },
];

// そのレベルの条件を満たしているか。
export function meets(results: readonly Result[], level: Level): boolean {
  if (!level.need) return true;
  const { rate } = level.need;
  return level.need.skills.every((s) => {
    const r = skillRate(results, s).rate;
    return r !== null && r >= rate - 1e-9;
  });
}

// 遊べるいちばん高いレベル。順番に解除する（とちゅうのレベルを飛ばさない）。
// all：大人向けの「すべてのレベルを解除」。
export function unlockedLevel(results: readonly Result[], all = false): number {
  if (all) return levels[levels.length - 1].level;
  let top = 1;
  for (const l of levels) {
    if (!meets(results, l)) break;
    top = l.level;
  }
  return top;
}

// 次のレベルまでの進みぐあい（子どもに見せる）。ぜんぶ解除ずみなら null。
export interface NextProgress {
  level: number;
  items: {
    skill: Skill;
    count: number;
    rate: number | null;
    need: number;
    done: boolean;
    dots: number; // 0〜5。5 で条件を満たす（まだ5問に満たないときは 解いた数）
  }[];
}
export function nextProgress(
  results: readonly Result[],
  all = false,
): NextProgress | null {
  const now = unlockedLevel(results, all);
  const next = levels.find((l) => l.level === now + 1);
  if (!next?.need) return null;
  const need = next.need.rate;
  return {
    level: next.level,
    items: next.need.skills.map((skill) => {
      const r = skillRate(results, skill);
      const done = r.rate !== null && r.rate >= need - 1e-9;
      const dots =
        r.rate === null
          ? Math.min(r.count, minCount)
          : done
            ? 5
            : Math.min(4, Math.floor((r.rate / need) * 5));
      return { skill, count: r.count, rate: r.rate, need, done, dots };
    }),
  };
}
