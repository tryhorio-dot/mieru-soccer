import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appChars, faces } from '../../scripts/fonts.mjs';

describe('丸い文字', () => {
  it('画面の文字は すべて fonts.css の ファイルに入っている（足りなければ npm run fonts）', () => {
    const list = faces(readFileSync('src/app/fonts.css', 'utf8'));
    for (const w of [500, 700]) {
      const mine = list.filter((f) => f.text.includes('font-weight: ' + w));
      const missing = [...appChars()].filter(
        (c) =>
          c > 0x7e &&
          // 絵文字などは フォントに ないので 対象外（端末の文字で出す）。
          c < 0x1f000 &&
          !mine.some((f) => f.ranges.some(([a, b]) => c >= a && c <= b)),
      );
      // フォントに もともと ない文字（全部の @font-face にも ない）は のぞく。
      const all = faces(
        readFileSync(
          'node_modules/@fontsource/zen-maru-gothic/' + w + '.css',
          'utf8',
        ),
      );
      const lacking = missing.filter((c) =>
        all.some((f) => f.ranges.some(([a, b]) => c >= a && c <= b)),
      );
      expect(lacking.map((c) => String.fromCodePoint(c))).toEqual([]);
    }
  });
});
