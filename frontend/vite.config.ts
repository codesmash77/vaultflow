import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'icons/woodland-180.png'],
      manifest: {
        name: 'VaultFlow',
        short_name: 'VaultFlow',
        description:
          'Track spending, plan budgets, and build savings.',
        theme_color: '#142621',
        background_color: '#142621',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icons/woodland-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/woodland-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/woodland-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Ledger and API responses never enter Cache Storage.
        skipWaiting: false,
        clientsClaim: false,
        runtimeCaching: [],
        navigateFallbackDenylist: [/^\/api(?:\/|$)/],
        importScripts: ['/retire-private-cache.js'],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
    },
  },
});
