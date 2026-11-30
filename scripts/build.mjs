import { build } from 'vite';
import config from '../vite.config.ts';
import { generateNotices } from './licenses.mjs';

// 先に実際の配信コードを確定し、その部品だけからライセンスを生成する。
await build({ ...config, configFile: false });
await generateNotices();
// 確定したライセンス本文のハッシュを precache に反映する。
const pwa = config.plugins
  .flat()
  .find((plugin) => plugin.name === 'vite-plugin-pwa');
if (!pwa?.api?.generateSW) throw new Error('PWA の生成 API が見つかりません');
await pwa.api.generateSW();
