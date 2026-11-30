import { test, expect } from 'vitest';
import {
  nextOffsideDisplay,
  offsideDisplay,
} from '../../src/domain/board/overlays';
import { BoardStore } from '../../src/board/store';
test('オフ→ライン→ライン＋目印→オフの順で循環する', () => {
  let options = { offsideLine: false, highlightOffside: false };
  for (const mode of ['LINE', 'MARKERS', 'OFF', 'LINE']) {
    options = nextOffsideDisplay(options);
    expect(offsideDisplay(options)).toBe(mode);
  }
});
test('表示パネルでも目印だけの状態を作らない', () => {
  const store = new BoardStore();
  store.setOverlays({ highlightOffside: true });
  expect(offsideDisplay(store.getSnapshot().overlays)).toBe('MARKERS');
  store.setOverlays({ offsideLine: false });
  expect(store.getSnapshot().overlays.highlightOffside).toBe(false);
  expect(offsideDisplay(store.getSnapshot().overlays)).toBe('OFF');
});
