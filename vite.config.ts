import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { ja } from './src/i18n/ja.ts';
export default defineConfig({
  base: '/tiki-taka/',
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
        id: '/tiki-taka/',
        name: ja.appName,
        short_name: ja.appName,
        description: ja.description,
        lang: 'ja',
        start_url: '/tiki-taka/',
        scope: '/tiki-taka/',
        display: 'standalone',
        file_handlers: [
          {
            action: '/tiki-taka/',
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
        // 丸い文字は 分けたファイルが多いので、はじめに全部は入れず、使ったものを とっておく
        // （一度ひらいた画面の文字は、オフラインでも 同じ見た目になる）。
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.endsWith('.woff2'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'fonts',
              expiration: { maxEntries: 400 },
            },
          },
        ],
      },
    }),
  ],
});
