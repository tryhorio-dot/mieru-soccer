import type { Result } from '../domain/progress/progress';
import { addResult, skills } from '../domain/progress/progress';
import { readSetting, writeSetting } from '../storage/boards';

// もんだいの結果と「すべてのレベルを解除」を、端末の中（IndexedDB）に覚える。外部には送らない。

export interface ProgressState {
  results: readonly Result[];
  unlockAll: boolean;
}
let state: ProgressState = { results: [], unlockAll: false };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const getProgress = () => state;
export function subscribeProgress(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// 保存されていた値を確かめてから使う（こわれた値は捨てる）。
const isResult = (v: unknown): v is Result => {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.skill === 'string' &&
    (skills as readonly string[]).includes(r.skill) &&
    (r.points === 0 || r.points === 1 || r.points === 3) &&
    typeof r.at === 'number' &&
    Number.isFinite(r.at)
  );
};

let loaded: Promise<void> | null = null;
export function loadProgress(): Promise<void> {
  loaded ??= (async () => {
    try {
      const [results, unlockAll] = await Promise.all([
        readSetting('progress'),
        readSetting('unlockAll'),
      ]);
      let rs: Result[] = [];
      if (Array.isArray(results))
        for (const r of results) if (isResult(r)) rs = addResult(rs, r);
      state = {
        // 読みこむ前に解いた分も残す。
        results: state.results.reduce(addResult, rs),
        unlockAll: unlockAll === true || state.unlockAll,
      };
      emit();
    } catch {
      /* 保存領域が使えないときは、記録なしで続ける。 */
    }
  })();
  return loaded;
}

export function recordResult(r: Result) {
  state = { ...state, results: addResult(state.results, r) };
  emit();
  void writeSetting('progress', state.results).catch(() => {});
}

export function setUnlockAll(on: boolean) {
  state = { ...state, unlockAll: on };
  emit();
  void writeSetting('unlockAll', on).catch(() => {});
}
