import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { ja } from './src/i18n/ja.ts';
export default defineConfig({
  base: '/mieru-soccer/',
  build: { license: { fileName: '.vite/bundled-licenses.json' } },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'icon.svg',
        'icon-192.png',
        'icon-512.png',
        'apple-touch-icon.png',
      ],
      manifest: {
        id: '/mieru-soccer/',
        name: ja.appName,
        short_name: ja.appName,
        description: ja.description,
        lang: 'ja',
        start_url: '/mieru-soccer/',
        scope: '/mieru-soccer/',
        display: 'standalone',
        file_handlers: [
          {
            action: '/mieru-soccer/',
            accept: { 'application/json': ['.tacboard'] },
          },
        ],
        background_color: '#f4f8f6',
        theme_color: '#145c43',
        icons: [
          {
            src: 'icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icon-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        sourcemap: true,
        globPatterns: ['**/*.{js,css,html,png,svg,txt}'],
        navigateFallback: 'index.html',
      },
    }),
  ],
});
