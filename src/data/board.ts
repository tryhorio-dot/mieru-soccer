import f8 from './formats/F8.json';
import f7 from './formats/F7.json';
import f6 from './formats/F6.json';
import f5s from './formats/F5S.json';
import f5 from './formats/F5.json';
import f11 from './formats/F11.json';
import f4 from './formats/F4.json';
import custom from './formats/CUSTOM.json';
import rawPresets from './formations/presets.json';
import { readFormation } from '../domain/board/formations';
import type { Formation } from '../domain/board/formations';
import type {
  FormatId,
  FormationPoint,
  PitchFormat,
} from '../domain/board/model';
export const formats: Record<FormatId, PitchFormat> = {
  F8: { ...f8, id: 'F8', markings: { ...f8.markings, kind: 'FOOTBALL' } },
  F7: { ...f7, id: 'F7', markings: { ...f7.markings, kind: 'FOOTBALL' } },
  F6: { ...f6, id: 'F6', markings: { ...f6.markings, kind: 'FOOTBALL' } },
  F5S: { ...f5s, id: 'F5S', markings: { ...f5s.markings, kind: 'FOOTBALL' } },
  F5: { ...f5, id: 'F5', markings: { ...f5.markings, kind: 'FUTSAL' } },
  F11: { ...f11, id: 'F11', markings: { ...f11.markings, kind: 'FOOTBALL' } },
  F4: { ...f4, id: 'F4', markings: { ...f4.markings, kind: 'FOOTBALL' } },
  CUSTOM: {
    ...custom,
    id: 'CUSTOM',
    markings: { ...custom.markings, kind: 'FOOTBALL' },
  },
};
// 旧形式は保存データ・計算の互換用に保持し、画面には現行の3種類だけ出す。
export const formatIds: FormatId[] = ['F5S', 'F8', 'F11'];
export const presets: Formation[] = rawPresets.map((raw) => {
  const preset = readFormation(raw);
  if (!preset) throw new Error('プリセットの定義が壊れています');
  return preset;
});
export function defaultFormation(id: FormatId): Formation {
  return presets.find((preset) => preset.formatIds.includes(id)) ?? presets[0];
}
export function formationFor(id: FormatId): FormationPoint[] {
  return defaultFormation(id).points.map((point) => ({ ...point }));
}
