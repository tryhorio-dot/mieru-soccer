import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
const notices = [];
for (const [location, entry] of Object.entries(lock.packages)) {
  if (!location || entry.link) continue;
  const directory = path.resolve(location);
  let names;
  try {
    names = await readdir(directory);
  } catch {
    continue;
  }
  const texts = [];
  for (const name of names.filter((name) =>
    /^(licen[cs]e|copying|notice)([.-]|$)/i.test(name),
  )) {
    const contents = await readFile(path.join(directory, name), 'utf8').catch(
      () => '',
    );
    if (contents) texts.push(name + '\n' + contents);
  }
  notices.push(
    location +
      '@' +
      entry.version +
      '\nLicense: ' +
      (entry.license ?? 'See package source') +
      '\n' +
      texts.join('\n'),
  );
}
await writeFile(
  'public/THIRD-PARTY-NOTICES.txt',
  notices.join('\n\n' + '='.repeat(72) + '\n\n'),
);
