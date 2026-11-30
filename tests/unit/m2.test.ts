import { describe, expect, it } from 'vitest';
import {
  presets,
  formats,
  defaultFormation,
  formatIds,
} from '../../src/data/board';
import {
  arrangeTeam,
  captureFormation,
  fitFormation,
  nearestFormations,
  readSavedFormation,
  rescalePieces,
} from '../../src/domain/board/formations';
import {
  boardViewport,
  cameraFor,
  gestureCamera,
  initialCamera,
  panCamera,
  visiblePoint,
  zoomCamera,
} from '../../src/domain/board/navigation';
import { toScreen, toWorld } from '../../src/domain/board/viewport';
import { configurePitch } from '../../src/domain/board/pitch-settings';
import { pitchMarks } from '../../src/domain/board/pitch';
import { BoardStore } from '../../src/board/store';
describe('M2 のフォーメーション', () => {
  it('指定されたプリセットを全て持ち、GK込みの人数と一致する', () => {
    const expected = {
      F8: ['3-3-1', '2-3-2', '3-2-2', '2-4-1', '2-1-3-1'],
      F7: ['2-3-1', '3-2-1', '2-1-2-1', '3-1-2'],
      F6: ['2-2-1', '2-1-2', '3-1-1', '1-3-1'],
      F5: ['1-2-1', '2-2', '3-1', '2-1-1'],
      F11: ['4-4-2', '4-3-3', '4-2-3-1', '3-5-2', '3-4-3', '5-3-2'],
    } as const;
    for (const [id, names] of Object.entries(expected))
      expect(
        presets
          .filter((preset) =>
            preset.formatIds.includes(id as keyof typeof expected),
          )
          .map((preset) => preset.name),
      ).toEqual(expect.arrayContaining([...names]));
    for (const preset of presets) {
      expect(preset.points.filter((p) => p.role === 'GK')).toHaveLength(1);
      expect(preset.points.length).toBe(
        preset.rows.reduce((a, b) => a + b, 0) + 1,
      );
      expect(
        preset.points.every(
          (p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1,
        ),
      ).toBe(true);
    }
  });
  it('人数が違うときは近い配置を選び、足す・減らす', () => {
    expect(nearestFormations(presets, 9, 'F8')[0].points).toHaveLength(8);
    expect(nearestFormations(presets, 10, 'F8')[0].points).toHaveLength(11);
    for (let count = 1; count <= 11; count++) {
      const points = fitFormation(
        nearestFormations(presets, count, 'F8')[0],
        count,
      );
      expect(points).toHaveLength(count);
      expect(points.filter((p) => p.role === 'GK')).toHaveLength(1);
      expect(new Set(points.map((p) => p.x + ':' + p.y)).size).toBe(count);
    }
    expect(() => fitFormation(presets[0], 0)).toThrow();
    expect(() => fitFormation(presets[0], 12)).toThrow();
  });
  it('片方の人数・配置だけを変え、相手とボールを変えない', () => {
    const store = new BoardStore(),
      before = store.getSnapshot();
    store.setCount('AWAY', 7);
    const after = store.getSnapshot();
    expect(after.pieces.filter((p) => p.teamId === 'AWAY')).toHaveLength(7);
    expect(after.pieces.filter((p) => p.teamId === 'HOME')).toEqual(
      before.pieces.filter((p) => p.teamId === 'HOME'),
    );
    expect(after.pieces.find((p) => p.id === 'ball')).toBe(
      before.pieces.find((p) => p.id === 'ball'),
    );
    store.setFormation('HOME', 'F8-2-3-2');
    expect(store.getSnapshot().formationIds.HOME).toBe('F8-2-3-2');
    expect(store.getSnapshot().counts.AWAY).toBe(7);
    store.reset();
    expect(store.getSnapshot().pieces).toHaveLength(16);
    expect(new Set(store.getSnapshot().pieces.map((p) => p.id)).size).toBe(16);
  });
  it('攻める向きが逆でも正しく配置し、元データを書き換えない', () => {
    const s = new BoardStore().getSnapshot(),
      preset = defaultFormation('F8');
    const arranged = arrangeTeam(s.pieces, 'HOME', preset, 8, s.pitch, false);
    const gk = arranged.find((p) => p.id === 'home-1')!;
    expect(gk.x).toBeCloseTo(68 * 0.95);
    expect(s.pieces.find((p) => p.id === 'home-1')?.x).toBeCloseTo(68 * 0.05);
  });
  it('保存と読み込みを検査し、ベンチの配置・破損データを保存扱いにしない', () => {
    const s = new BoardStore().getSnapshot();
    const saved = captureFormation(
      'user-test',
      '配置A',
      s.pieces,
      'AWAY',
      s.pitch,
      true,
    )!;
    expect(saved.points[0].x).toBeCloseTo(0.05);
    expect(readSavedFormation(JSON.parse(JSON.stringify(saved)))).toEqual(
      saved,
    );
    for (const invalid of [
      null,
      {},
      { ...saved, id: 'F8-3-3-1' },
      { ...saved, name: '' },
      { ...saved, points: [{ x: -1, y: 0, role: 'GK' }] },
      { ...saved, points: [{ x: 0.1, y: 0.2, role: 'UNKNOWN' }] },
    ])
      expect(readSavedFormation(invalid)).toBeNull();
    expect(
      captureFormation(
        'user-test',
        '配置A',
        s.pieces.map((p) => (p.id === 'home-1' ? { ...p, x: -2 } : p)),
        'HOME',
        s.pitch,
        true,
      ),
    ).toBeNull();
  });
});
describe('M2 の拡大・移動', () => {
  const pitch = formats.F8;
  for (const [width, height] of [
    [780, 600],
    [600, 780],
  ])
    it(width + 'pxでピンチの中心とパンを保つ', () => {
      const initial = initialCamera(pitch, 'FULL', true),
        view = boardViewport(width, height, pitch, 'FULL', true, initial);
      const anchor = { x: width / 2 - 40, y: height / 2 - 20 },
        world = toWorld(anchor, view);
      const camera = zoomCamera(view, 2, anchor),
        zoomed = boardViewport(width, height, pitch, 'FULL', true, camera);
      expect(camera.zoom).toBe(2);
      const restored = toScreen(world, zoomed);
      expect(restored.x).toBeCloseTo(anchor.x);
      expect(restored.y).toBeCloseTo(anchor.y);
      const delta = { x: 30, y: 20 },
        panned = panCamera(zoomed, delta),
        pannedView = boardViewport(width, height, pitch, 'FULL', true, panned);
      const shifted = toScreen(world, pannedView);
      expect(shifted.x).toBeCloseTo(anchor.x + 30);
      expect(shifted.y).toBeCloseTo(anchor.y + 20);
      const start = [
        { x: width / 2 - 50, y: height / 2 },
        { x: width / 2 + 50, y: height / 2 },
      ] as const;
      const now = [
        { x: width / 2 - 70, y: height / 2 + 20 },
        { x: width / 2 + 130, y: height / 2 + 20 },
      ] as const;
      const gesture = gestureCamera(view, start, now),
        final = boardViewport(width, height, pitch, 'FULL', true, gesture);
      expect(gesture.zoom).toBe(2);
      const midpoint = toScreen(initial.center, final);
      expect(midpoint.x).toBeCloseTo(width / 2 + 30);
      expect(midpoint.y).toBeCloseTo(height / 2 + 20);
    });
  it('拡大率と移動範囲に上限・下限を持ち、不正値で壊れない', () => {
    const view = boardViewport(
      780,
      600,
      pitch,
      'FULL',
      true,
      initialCamera(pitch, 'FULL', true),
    );
    expect(zoomCamera(view, 99, { x: 390, y: 300 }).zoom).toBe(4);
    expect(zoomCamera(view, 0.01, { x: 390, y: 300 }).zoom).toBe(1);
    expect(zoomCamera(view, NaN, { x: 0, y: 0 })).toEqual(cameraFor(view));
    const pan = panCamera(view, { x: 100000, y: -100000 });
    expect(pan.center).toEqual({ x: -5, y: 55 });
    const rotated = boardViewport(600, 780, pitch, 'FULL', true, {
      zoom: 2,
      center: { x: 20, y: 30 },
    });
    expect(cameraFor(rotated).center.x).toBeCloseTo(20);
    expect(cameraFor(rotated).center.y).toBeCloseTo(30);
  });
  it('ハーフの表示範囲を攻める向きに合わせる', () => {
    for (const attacksRight of [true, false]) {
      const attack = initialCamera(pitch, 'HALF_ATTACK', attacksRight),
        defense = initialCamera(pitch, 'HALF_DEFENSE', attacksRight);
      expect(attack.center.x).toBe(attacksRight ? 51 : 17);
      expect(defense.center.x).toBe(attacksRight ? 17 : 51);
    }
    const view = boardViewport(
      780,
      600,
      pitch,
      'HALF_ATTACK',
      true,
      initialCamera(pitch, 'HALF_ATTACK', true),
    );
    expect(visiblePoint({ x: 15, y: 25 }, view)).toBe(false);
    expect(visiblePoint({ x: 50, y: 25 }, view)).toBe(true);
  });
});
describe('M2 のグラウンド寸法', () => {
  it('フットサルはオフサイドなしに固定し、カスタムは設定を選べる', () => {
    const settings = {
      lengthM: 40,
      widthM: 20,
      goalWidthM: 3,
      goalHeightM: 2,
      offsideEnabled: true,
      lineBase: 'FUTSAL' as const,
    };
    expect(
      configurePitch(formats.F5, formats.F5, settings)?.offsideEnabled,
    ).toBe(false);
    expect(
      configurePitch(formats.CUSTOM, formats.F5, settings)?.offsideEnabled,
    ).toBe(true);
    expect(
      configurePitch(formats.CUSTOM, formats.F5, {
        ...settings,
        offsideEnabled: false,
      })?.offsideEnabled,
    ).toBe(false);
  });
  it('11人制・4人制・カスタムの初期値と11人制のライン', () => {
    expect(formatIds).toHaveLength(3);
    expect(formats.F11).toMatchObject({
      players: 11,
      lengthM: 105,
      widthM: 68,
      goalWidthM: 7.32,
      goalHeightM: 2.44,
    });
    expect(formats.F4).toMatchObject({
      players: 4,
      lengthM: 30,
      widthM: 20,
      goalWidthM: 3,
      goalHeightM: 2,
      offsideEnabled: false,
    });
    const marks = pitchMarks(formats.F11),
      get = (id: string) => marks.find((mark) => mark.id === id);
    expect(get('left-penalty-area')).toMatchObject({
      width: 16.5,
      height: 40.32,
    });
    expect(get('left-goal-area')).toMatchObject({ width: 5.5, height: 18.32 });
    expect(get('left-penalty-mark')).toMatchObject({ x: 11, radius: 0.11 });
    expect(get('center-circle')).toMatchObject({ radius: 9.15 });
    expect(get('substitution-0')).toBeUndefined();
  });
  it('寸法を変更しても位置を比率で保ち、固定の土台を勝手に縮めない', () => {
    const settings = {
      lengthM: 136,
      widthM: 100,
      goalWidthM: 5,
      goalHeightM: 2.15,
      offsideEnabled: true,
      lineBase: 'EIGHT' as const,
    };
    const next = configurePitch(formats.F8, formats.F8, settings)!;
    expect(next.markings.penaltyDepthM).toBe(12);
    const original = new BoardStore().getSnapshot().pieces,
      changed = rescalePieces(original, formats.F8, next);
    expect(changed.find((p) => p.id === 'ball')).toMatchObject({
      x: 68,
      y: 50,
    });
    expect(original.find((p) => p.id === 'ball')).toMatchObject({
      x: 34,
      y: 25,
    });
    const scaled = configurePitch(formats.CUSTOM, formats.F8, {
      ...settings,
      lengthM: 34,
      widthM: 25,
      lineBase: 'SCALED_EIGHT',
    })!;
    expect(scaled.markings).toMatchObject({
      penaltyDepthM: 6,
      centerRadiusM: 3.5,
    });
  });
  it('ラインが収まらない寸法と不正値を拒否する', () => {
    const settings = {
      lengthM: 35,
      widthM: 20,
      goalWidthM: 5,
      goalHeightM: 2,
      offsideEnabled: false,
      lineBase: 'ELEVEN' as const,
    };
    expect(configurePitch(formats.CUSTOM, formats.F11, settings)).toBeNull();
    for (const lengthM of [0, -1, NaN, Infinity])
      expect(
        configurePitch(formats.CUSTOM, formats.F8, { ...settings, lengthM }),
      ).toBeNull();

    const futsal = configurePitch(formats.CUSTOM, formats.F5, {
      ...settings,
      lengthM: 40,
      widthM: 25,
      lineBase: 'FUTSAL',
    })!;
    expect(futsal.markings.penaltyJoinWidthM).toBeCloseTo(5.16);
    expect(formats.F5.markings.penaltyJoinWidthM).toBe(3.16);
  });
});
