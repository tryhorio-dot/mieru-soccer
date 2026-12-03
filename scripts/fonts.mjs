// 丸い文字（Zen Maru Gothic）の @font-face から、アプリの文字が入っている ファイルだけを
// えらんで src/app/fonts.css を作る（全部だと CSS だけで 300KB をこえるため）。
// 画面の文字を ふやしたら `npm run fonts` で作り直す（単体テストが 足りない文字を知らせる）。
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const pkg = 'node_modules/@fontsource/zen-maru-gothic';
const weights = [500, 700];

// アプリの文字：src の .ts / .tsx に書かれた文字（コメントは 画面に出ないので のぞく）と英数字。
export function appChars(dir = 'src') {
  const set = new Set();
  for (let c = 0x20; c <= 0x7e; c++) set.add(c);
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(f)) {
        const code = readFileSync(p, 'utf8')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/\/\/.*$/gm, '');
        for (const c of code) set.add(c.codePointAt(0));
      }
    }
  };
  walk(dir);
  return set;
}
// unicode-range（U+30-39,U+ff01 など）を [始め, 終わり] の並びに。
export function parseRange(r) {
  return r.split(',').map((s) => {
    const [a, b] = s.trim().slice(2).split('-');
    return [parseInt(a, 16), parseInt(b ?? a, 16)];
  });
}
export function faces(css) {
  return [...css.matchAll(/@font-face\s*{[^}]*}/g)].map((m) => ({
    text: m[0],
    ranges: parseRange(/unicode-range:\s*([^;]+);/.exec(m[0])[1]),
  }));
}

if (process.argv[1]?.endsWith('fonts.mjs')) {
  const chars = [...appChars()];
  let out =
    '/* scripts/fonts.mjs が作るファイル（手で書きかえない）。Zen Maru Gothic: SIL OFL 1.1 */\n';
  let files = 0;
  for (const w of weights) {
    const css = readFileSync(join(pkg, w + '.css'), 'utf8');
    for (const f of faces(css)) {
      if (!chars.some((c) => f.ranges.some(([a, b]) => c >= a && c <= b)))
        continue;
      files++;
      out +=
        f.text
          // woff2 だけを使う（今のブラウザは すべて対応）。
          .replace(/,\s*url\([^)]*\.woff\) format\('woff'\)/, '')
          .replace(
            /url\(\.\/files\//,
            'url(../../node_modules/@fontsource/zen-maru-gothic/files/',
          ) + '\n';
    }
  }
  writeFileSync('src/app/fonts.css', out);
  console.log('fonts.css:', files, 'files');
}
