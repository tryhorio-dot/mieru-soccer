import type { PitchFormat } from './model';
export type LineBase = 'SCALED_EIGHT' | 'EIGHT' | 'ELEVEN' | 'FUTSAL';
export interface PitchSettings {
  lengthM: number;
  widthM: number;
  goalWidthM: number;
  goalHeightM: number;
  offsideEnabled: boolean;
  lineBase: LineBase;
}
export function configurePitch(
  current: PitchFormat,
  base: PitchFormat,
  settings: PitchSettings,
): PitchFormat | null {
  if (
    ![
      settings.lengthM,
      settings.widthM,
      settings.goalWidthM,
      settings.goalHeightM,
    ].every((n) => Number.isFinite(n) && n > 0)
  )
    return null;
  const sx =
    settings.lineBase === 'SCALED_EIGHT' ? settings.lengthM / base.lengthM : 1;
  const sy =
    settings.lineBase === 'SCALED_EIGHT' ? settings.widthM / base.widthM : 1;
  const sr = Math.min(sx, sy),
    m = base.markings;
  const markings = {
    ...m,
    centerRadiusM: m.centerRadiusM * sr,
    cornerRadiusM: m.cornerRadiusM * sr,
    penaltyDepthM: m.penaltyDepthM * sx,
    penaltySideM: m.penaltySideM * sy,
    penaltyMarkM: m.penaltyMarkM * sx,
    penaltyArcM: m.penaltyArcM * sr,
    goalAreaDepthM: m.goalAreaDepthM * sx,
    goalAreaSideM: m.goalAreaSideM * sy,
    substitutionStartM: m.substitutionStartM * sx,
    substitutionLengthM: m.substitutionLengthM * sx,
    penaltyJoinWidthM:
      m.kind === 'FUTSAL'
        ? settings.goalWidthM + (m.penaltyJoinWidthM - base.goalWidthM)
        : 0,
  };
  const result = {
    ...current,
    ...settings,
    // フットサルは利用者の決定に従い、設定経路でも必ずオフサイドなしにする。
    offsideEnabled: current.id === 'F5' ? false : settings.offsideEnabled,
    markings,
    source: base.source,
  };
  if (
    settings.goalWidthM >= settings.widthM ||
    markings.centerRadiusM * 2 > Math.min(settings.lengthM, settings.widthM) ||
    markings.penaltyDepthM * 2 > settings.lengthM ||
    (markings.kind === 'FOOTBALL' &&
      settings.goalWidthM + 2 * markings.penaltySideM > settings.widthM) ||
    (markings.kind === 'FUTSAL' &&
      (markings.penaltyJoinWidthM + 2 * markings.penaltyDepthM >
        settings.widthM ||
        markings.secondPenaltyMarkM * 2 > settings.lengthM ||
        2 * (markings.substitutionStartM + markings.substitutionLengthM) >
          settings.lengthM))
  )
    return null;
  return result;
}
