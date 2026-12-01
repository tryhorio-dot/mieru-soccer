// 単体テスト用の固定の問題（もんだいモードでは使わない）。内容は LICENSE-CONTENT（CC BY-NC 4.0）に従う。
import type { Quiz, QuizRule } from '../../src/domain/quiz/quiz';
import { initialPieces, defaultAppearance } from '../../src/domain/board/model';
import { formats, formationFor } from '../../src/data/board';
import { passDefaults } from '../../src/domain/board/pass-lanes';
import { quizJa as t } from '../../src/i18n/quiz-ja';
const pitch = formats.F8;
const positions: Record<string, [number, number]> = {
  'home-1': [10, 25],
  'home-2': [30, 25],
  'home-3': [10, 40],
  'away-1': [20, 25],
  'away-2': [50, 25],
  'away-3': [60, 40],
  ball: [10, 25],
};
function sample(id: string, rule: QuizRule): Quiz {
  const pieces = initialPieces(pitch, formationFor('F8')).map((p, index) => {
    let [x, y] = positions[p.id] ?? [-100, index * 2];
    if (rule.type === 'BLOCK_LANE' && p.id === 'away-1') y = 12;
    if (rule.type === 'IS_OFFSIDE') {
      if (p.id === 'home-2') {
        x = 60;
        y = 12;
      }
      if (p.id === 'away-1') x = 63;
      if (p.id === 'away-3') x = 45;
    }
    return { ...p, x, y };
  });
  return {
    id,
    rule,
    question: t.types[rule.type],
    hint: t.hints[rule.type],
    scene: {
      pitch,
      pieces,
      homeAttacksRight: true,
      appearance: defaultAppearance,
      pass: passDefaults,
    },
  };
}
export const sampleQuizzes: readonly Quiz[] = [
  sample('sample-pass', {
    type: 'PASS_RECEIVE',
    ownerId: 'home-1',
    playerId: 'home-2',
  }),
  sample('sample-offside', { type: 'IS_OFFSIDE', playerId: 'home-2' }),
  sample('sample-block', {
    type: 'BLOCK_LANE',
    ownerId: 'home-1',
    targetId: 'home-2',
    playerId: 'away-1',
  }),
  sample('sample-space', {
    type: 'FIND_SPACE',
    teamId: 'HOME',
    minDistanceM: 5,
  }),
];
