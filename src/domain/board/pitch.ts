import type { PitchFormat } from './model';
export type PitchMark =
  | { id: string; type: 'line'; x1: number; y1: number; x2: number; y2: number }
  | {
      id: string;
      type: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | {
      id: string;
      type: 'circle';
      x: number;
      y: number;
      radius: number;
      filled?: boolean;
    }
  | {
      id: string;
      type: 'arc';
      x: number;
      y: number;
      radius: number;
      start: number;
      end: number;
    };
export function pitchMarks(format: PitchFormat): PitchMark[] {
  const {
    lengthM: length,
    widthM: width,
    goalWidthM: goal,
    markings: m,
  } = format;
  const mid = width / 2;
  const marks: PitchMark[] = [
    { id: 'boundary', type: 'rect', x: 0, y: 0, width: length, height: width },
    {
      id: 'halfway',
      type: 'line',
      x1: length / 2,
      y1: 0,
      x2: length / 2,
      y2: width,
    },
    {
      id: 'center-circle',
      type: 'circle',
      x: length / 2,
      y: mid,
      radius: m.centerRadiusM,
    },
    {
      id: 'center-mark',
      type: 'circle',
      x: length / 2,
      y: mid,
      radius: m.pointRadiusM ?? 0.15,
      filled: true,
    },
    {
      id: 'left-goal',
      type: 'rect',
      x: -format.goalDepthM,
      y: mid - goal / 2,
      width: format.goalDepthM,
      height: goal,
    },
    {
      id: 'right-goal',
      type: 'rect',
      x: length,
      y: mid - goal / 2,
      width: format.goalDepthM,
      height: goal,
    },
  ];
  for (const [index, [x, y, start]] of [
    [0, 0, 0],
    [length, 0, Math.PI / 2],
    [length, width, Math.PI],
    [0, width, Math.PI * 1.5],
  ].entries()) {
    marks.push({
      id: 'corner-' + index,
      type: 'arc',
      x,
      y,
      radius: m.cornerRadiusM,
      start,
      end: start + Math.PI / 2,
    });
  }
  for (const side of ['left', 'right'] as const) {
    const right = side === 'right';
    const x = right ? length : 0;
    const sign = right ? -1 : 1;
    marks.push({
      id: side + '-penalty-mark',
      type: 'circle',
      x: x + sign * m.penaltyMarkM,
      y: mid,
      radius: m.pointRadiusM ?? 0.15,
      filled: true,
    });
    if (m.kind === 'FUTSAL') {
      const halfJoin = m.penaltyJoinWidthM / 2,
        radius = m.penaltyDepthM;
      marks.push(
        {
          id: side + '-penalty-top',
          type: 'arc',
          x,
          y: mid - halfJoin,
          radius,
          start: right ? Math.PI : -Math.PI / 2,
          end: right ? Math.PI * 1.5 : 0,
        },
        {
          id: side + '-penalty-bottom',
          type: 'arc',
          x,
          y: mid + halfJoin,
          radius,
          start: right ? Math.PI / 2 : 0,
          end: right ? Math.PI : Math.PI / 2,
        },
        {
          id: side + '-penalty-front',
          type: 'line',
          x1: x + sign * radius,
          y1: mid - halfJoin,
          x2: x + sign * radius,
          y2: mid + halfJoin,
        },
        {
          id: side + '-second-penalty-mark',
          type: 'circle',
          x: x + sign * m.secondPenaltyMarkM,
          y: mid,
          radius: m.pointRadiusM ?? 0.15,
          filled: true,
        },
      );
    } else {
      const penaltyWidth = goal + 2 * m.penaltySideM,
        goalAreaWidth = goal + 2 * m.goalAreaSideM;
      const angle = Math.acos(
        Math.min(1, (m.penaltyDepthM - m.penaltyMarkM) / m.penaltyArcM),
      );
      marks.push(
        {
          id: side + '-penalty-area',
          type: 'rect',
          x: right ? length - m.penaltyDepthM : 0,
          y: mid - penaltyWidth / 2,
          width: m.penaltyDepthM,
          height: penaltyWidth,
        },
        {
          id: side + '-goal-area',
          type: 'rect',
          x: right ? length - m.goalAreaDepthM : 0,
          y: mid - goalAreaWidth / 2,
          width: m.goalAreaDepthM,
          height: goalAreaWidth,
        },
        {
          id: side + '-penalty-arc',
          type: 'arc',
          x: x + sign * m.penaltyMarkM,
          y: mid,
          radius: m.penaltyArcM,
          start: (right ? Math.PI : 0) - angle,
          end: (right ? Math.PI : 0) + angle,
        },
      );
    }
  }
  const ranges =
    m.kind === 'FUTSAL'
      ? [
          [
            length / 2 - m.substitutionStartM - m.substitutionLengthM,
            length / 2 - m.substitutionStartM,
          ],
          [
            length / 2 + m.substitutionStartM,
            length / 2 + m.substitutionStartM + m.substitutionLengthM,
          ],
        ]
      : [
          [
            length / 2 - m.substitutionLengthM / 2,
            length / 2 + m.substitutionLengthM / 2,
          ],
        ];
  if (m.substitutionLengthM > 0)
    ranges.forEach(([from, to], index) => {
      marks.push({
        id: 'substitution-' + index,
        type: 'line',
        x1: from,
        y1: width,
        x2: to,
        y2: width,
      });
      for (const [end, x] of [from, to].entries())
        marks.push({
          id: 'substitution-' + index + '-' + end,
          type: 'line',
          x1: x,
          y1: width - 0.4,
          x2: x,
          y2: width + 0.4,
        });
    });
  if (m.cornerDistanceM) {
    for (const x of [0, length])
      for (const y of [0, width]) {
        const sx = x === 0 ? 1 : -1,
          sy = y === 0 ? 1 : -1,
          d = m.cornerDistanceM;
        marks.push({
          id: 'corner-distance-x-' + x + '-' + y,
          type: 'line',
          x1: x + sx * d,
          x2: x + sx * d,
          y1: y - sy * 0.05,
          y2: y - sy * 0.35,
        });
        marks.push({
          id: 'corner-distance-y-' + x + '-' + y,
          type: 'line',
          x1: x - sx * 0.05,
          x2: x - sx * 0.35,
          y1: y + sy * d,
          y2: y + sy * d,
        });
      }
  }
  return marks;
}
