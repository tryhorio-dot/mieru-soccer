import { readFile, readdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';

export async function generateNotices() {
  const bundled = JSON.parse(
    await readFile('dist/.vite/bundled-licenses.json', 'utf8'),
  );
  const packages = new Map(bundled.map((entry) => [entry.name, entry]));
  const maps = (await readdir('dist')).filter((name) =>
    /^workbox-.*\.js\.map$/.test(name),
  );
  if (!maps.length)
    throw new Error('Workbox の実行部品を調べる source map がありません');
  for (const name of maps) {
    const sourceMap = JSON.parse(
      await readFile(path.join('dist', name), 'utf8'),
    );
    for (const source of sourceMap.sources) {
      const match = source
        .replaceAll('\\', '/')
        .match(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)/);
      if (!match || packages.has(match[1])) continue;
      const directory = path.resolve('node_modules', match[1]);
      const pkg = JSON.parse(
        await readFile(path.join(directory, 'package.json'), 'utf8'),
      );
      const names = (await readdir(directory))
        .filter((file) => /^(licen[cs]e|copying|notice)([.-]|$)/i.test(file))
        .sort();
      const texts = await Promise.all(
        names.map((file) => readFile(path.join(directory, file), 'utf8')),
      );
      if (!texts.length)
        throw new Error('ライセンス本文がありません: ' + pkg.name);
      packages.set(pkg.name, {
        name: pkg.name,
        version: pkg.version,
        identifier: pkg.license,
        text: texts.join('\n\n'),
      });
    }
  }
  if (![...packages.keys()].some((name) => name === 'workbox-precaching')) {
    throw new Error('Workbox の部品一覧を取得できませんでした');
  }
  const notices = [...packages.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((entry) => {
      if (!entry.text?.trim())
        throw new Error('ライセンス本文がありません: ' + entry.name);
      return (
        entry.name +
        '@' +
        entry.version +
        '\nLicense: ' +
        entry.identifier +
        '\n\n' +
        entry.text.trim()
      );
    });
  // 実際に同梱するアイコン素材のライセンスも配布物に含める。
  notices.push(
    'Material Symbols Rounded — Google\nLicense: Apache-2.0\nSource: https://github.com/google/material-design-icons/tree/10ecc14790612ca8fd164e3f4ffe9c16fc50d5b7\n\n' +
      (await readFile('third_party/material-symbols/LICENSE', 'utf8')).trim(),
  );
  // 丸い文字（CSS から読みこむので、上の JS の一覧には出ない）。
  const font = 'node_modules/@fontsource/zen-maru-gothic';
  const fontPkg = JSON.parse(
    await readFile(path.join(font, 'package.json'), 'utf8'),
  );
  notices.push(
    'Zen Maru Gothic (' +
      fontPkg.name +
      '@' +
      fontPkg.version +
      ')' +
      String.fromCharCode(10) +
      'License: ' +
      fontPkg.license +
      String.fromCharCode(10, 10) +
      (await readFile(path.join(font, 'LICENSE'), 'utf8')).trim(),
  );
  await writeFile(
    'dist/THIRD-PARTY-NOTICES.txt',
    notices.join('\n\n' + '='.repeat(72) + '\n\n') + '\n',
  );
  await rm('dist/.vite/bundled-licenses.json');
  console.log('配信される実行部品のライセンス: ' + packages.size + ' 件');
}
