import type { FormatId } from '../domain/board/model';
import { defaultAppearance } from '../domain/board/model';
import { passDefaults } from '../domain/board/pass-lanes';
import type { QuizSetup } from '../domain/quiz/generate';
import { formats, presets } from './board';

// もんだいモードで選べる人数制。
export const quizFormatIds = [
  'F5S',
  'F8',
  'F11',
] as const satisfies readonly FormatId[];

// 人数制ごとの、問題を作る材料（グラウンドと、その人数制のフォーメーション）。
export function quizSetup(id: FormatId): QuizSetup {
  return {
    pitch: formats[id],
    formations: presets
      .filter((preset) => preset.formatIds.includes(id))
      .map((preset) => preset.points),
    pass: passDefaults,
    appearance: defaultAppearance,
  };
}
