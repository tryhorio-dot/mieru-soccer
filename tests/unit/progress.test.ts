import { describe, expect, it } from 'vitest';
import type { Points, Result, Skill } from '../../src/domain/progress/progress';
import {
  addResult,
  levels,
  nextProgress,
  pointsOf,
  skillOf,
  skillRate,
  unlockedLevel,
} from '../../src/domain/progress/progress';

const add = (rs: Result[], skill: Skill, ...points: Points[]) =>
  points.reduce<Result[]>(
    (acc, p, i) => addResult(acc, { skill, points: p, at: i }),
    rs,
  );

describe('もんだいの記録とティキタカのレベル', () => {
  it('点は ◎ 3・○ 1・△ 0', () => {
    expect([pointsOf('GREAT'), pointsOf('GOOD'), pointsOf('TRY')]).toEqual([
      3, 1, 0,
    ]);
  });
  it('問題の種類を構成要素に分ける（古い種類も同じ練習として数える）', () => {
    expect(skillOf('PASS_GIVE')).toBe('GIVE');
    expect(skillOf('PASS_RECEIVE')).toBe('RECEIVE');
    expect(skillOf('RUN_SPACE')).toBe('SPACE');
    expect(skillOf('FIND_SPACE')).toBe('SPACE');
    expect(skillOf('OFFSIDE_PASS')).toBe('OFFSIDE');
    expect(skillOf('IS_OFFSIDE')).toBe('OFFSIDE');
    expect(skillOf('DEFEND')).toBe('DEFEND');
    expect(skillOf('BLOCK_LANE')).toBe('DEFEND');
  });
  it('割合は最近の10問の点 ÷（3×問題数）。5問に満たないうちは判定しない', () => {
    let rs = add([], 'GIVE', 3, 3, 3, 3);
    expect(skillRate(rs, 'GIVE')).toEqual({
      skill: 'GIVE',
      count: 4,
      rate: null,
    });
    rs = add(rs, 'GIVE', 1);
    expect(skillRate(rs, 'GIVE').rate).toBeCloseTo(13 / 15);
    // ○ だけでは 33%
    expect(
      skillRate(add([], 'SPACE', 1, 1, 1, 1, 1), 'SPACE').rate,
    ).toBeCloseTo(1 / 3);
  });
  it('記録は構成要素ごとに最近の10問だけ残す（昔の失敗が残りつづけない）', () => {
    let rs = add([], 'GIVE', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    rs = add(rs, 'RECEIVE', 3);
    rs = add(rs, 'GIVE', 3, 3, 3, 3, 3, 3, 3);
    expect(rs.filter((r) => r.skill === 'GIVE')).toHaveLength(10);
    expect(skillRate(rs, 'GIVE').rate).toBeCloseTo(21 / 30);
    expect(rs.filter((r) => r.skill === 'RECEIVE')).toHaveLength(1);
  });
  it('レベルは順番に解除する。条件を満たさないレベルの先へは進まない', () => {
    expect(levels.map((l) => l.limitS)).toEqual([null, 30, 20, 12, 8]);
    expect(unlockedLevel([])).toBe(1);
    // パスを だす・うける が 60% 以上でレベル2
    let rs = add([], 'GIVE', 3, 3, 3, 0, 1);
    rs = add(rs, 'RECEIVE', 3, 3, 1, 3, 0);
    expect(unlockedLevel(rs)).toBe(2);
    // 5種類すべて 80% あっても、レベル3の条件（4種類 60%）を順に満たすので 5 まで
    for (const s of ['GIVE', 'RECEIVE', 'SPACE', 'OFFSIDE', 'DEFEND'] as const)
      rs = add(rs, s, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3);
    expect(unlockedLevel(rs)).toBe(5);
    // 大人向けの「すべて解除」
    expect(unlockedLevel([], true)).toBe(5);
  });
  it('次のレベルまでの進みぐあいを、5つの点で見せる', () => {
    const rs = add(add([], 'GIVE', 3, 3, 3, 3, 3), 'RECEIVE', 1, 0, 3);
    const next = nextProgress(rs)!;
    expect(next.level).toBe(2);
    expect(next.items).toEqual([
      expect.objectContaining({ skill: 'GIVE', done: true, dots: 5 }),
      // まだ3問：判定はしない（点は解いた数）
      expect.objectContaining({ skill: 'RECEIVE', rate: null, dots: 3 }),
    ]);
    expect(nextProgress([], true)).toBeNull();
  });
});
