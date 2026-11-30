import f8 from './formats/F8.json';
import f7 from './formats/F7.json';
import f6 from './formats/F6.json';
import f5s from './formats/F5S.json';
import f5 from './formats/F5.json';
import placements from './formations/initial.json';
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
};
export const formatIds = Object.keys(formats) as FormatId[];
export function formationFor(id: FormatId): FormationPoint[] {
  return placements[id].map((point, index) => ({
    ...point,
    role:
      index === 0 ? 'GK' : point.x < 0.25 ? 'DF' : point.x < 0.4 ? 'MF' : 'FW',
  }));
}
