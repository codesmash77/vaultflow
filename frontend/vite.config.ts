import { createHash } from 'node:crypto';
import { readdirSync,readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';


const hash=createHash('sha256');
const hashFile=(file: string)=>{hash.update(file.replaceAll('\\','/'));hash.update(readFileSync(file));};
const hashDir=(dir: string)=>{for(const entry of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){const file=join(dir,entry.name);if(entry.isDirectory())hashDir(file);else if(entry.isFile())hashFile(file);}};
hashDir('src');hashDir('public');hashFile('index.html');hashFile('vite.config.ts');hashFile('scripts/immutable-worker.template.js');hashFile('scripts/immutable-worker.mjs');hashFile('scripts/handoff-worker.template.js');hashFile('cohort-base.json');
const release=hash.digest('hex').slice(0,12);

export default defineConfig({
  define:{__PERSONAL_RELEASE__:JSON.stringify(release)},
  plugins: [
    react(),
    { name:'vaultflow-build-id',transformIndexHtml:()=>[{tag:'meta',attrs:{name:'vaultflow-build',content:release},injectTo:'head'}] },
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'pwa-icons/twilight-seal-16.8cbfb63cb1b66f855c57a901f608de21e08177eacdb1041245a0598f0d0b7638.png', 'pwa-icons/twilight-seal-32.ee6aff2818539dcd8abe021cba96798741bd2bb875fe529832b1a73d92224d56.png', 'pwa-icons/twilight-seal-favicon.2355e63cb879a7fb4c69bb3759c3d9294532bf42785405e0ccd38b9ba4406e59.svg', 'pwa-icons/twilight-seal-180.d4ea58619209c1753b705580cdb8b95c5eccd88ecc56159407cc42455d314447.png'],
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
          { src: '/pwa-icons/twilight-seal-192.09349d7576790dd18afd0a90f948763536b23c0f845dfb520c1ea174935a6a19.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-icons/twilight-seal-512.15d79bdb996c8c8f9e20a8b1095365645b7072c31906a70e11d8bb1ce9096863.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pwa-icons/twilight-seal-maskable-512.0c17d59be1c2945e8db7fda39db76fc6c5a1161d2605b88d06f7ff06ccab8a70.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
        // Ledger and API responses never enter Cache Storage.
        skipWaiting: false,
        clientsClaim: false,
        runtimeCaching: [],
        navigateFallbackDenylist: [/^\/api(?:\/|$)/],
        importScripts: ['/retire-private-cache.js','/safe-update-worker.js'],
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
