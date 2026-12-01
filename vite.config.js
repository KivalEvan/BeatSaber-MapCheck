import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';
import { VitePWA } from 'vite-plugin-pwa';

function offlineWorkerAssetsPlugin() {
   return {
      name: 'offline-worker-assets',
      generateBundle(_options, bundle) {
         const chunks = Object.values(bundle).filter((output) => output.type === 'chunk');
         const entry = chunks.find(
            (chunk) =>
               chunk.isEntry &&
               chunk.facadeModuleId?.replaceAll('\\', '/').endsWith('/src/worker/map.worker.ts'),
         );
         if (!entry) return;
         this.emitFile({
            type: 'asset',
            fileName: 'offline-worker-assets.json',
            source: JSON.stringify({
               entry: entry.fileName,
               chunks: chunks.filter((chunk) => chunk !== entry).map((chunk) => chunk.fileName),
            }),
         });
      },
   };
}

export default defineConfig(({ command }) => ({
   test: { environment: 'node' },
   plugins: [
      solid(),
      VitePWA({
         base: '/BeatSaber-MapCheck/',
         scope: '/BeatSaber-MapCheck/',
         registerType: 'prompt',
         injectRegister: false,
         manifest: {
            name: 'Beat Saber Map Check',
            short_name: 'Map Check',
            description: 'An extensive Beat Saber map overview by @kivalevan.',
            theme_color: '#dd0000',
            background_color: '#151515',
            display: 'standalone',
            start_url: '/BeatSaber-MapCheck/',
            scope: '/BeatSaber-MapCheck/',
            icons: [
               {
                  src: 'img/icon-192.png',
                  sizes: '192x192',
                  type: 'image/png',
               },
               {
                  src: 'img/icon-512.png',
                  sizes: '512x512',
                  type: 'image/png',
               },
               {
                  src: 'img/icon-512.png',
                  sizes: '512x512',
                  type: 'image/png',
                  purpose: 'maskable',
               },
            ],
         },
         workbox: {
            cleanupOutdatedCaches: true,
            clientsClaim: true,
            globPatterns: [
               '**/*.{js,css,html,png,jpg,jpeg,svg,ico,webp,woff2}',
               '**/offline-worker-assets.json',
            ],
            globIgnores: [
               '**/map.worker-*.js',
               '**/beatmap-*.js',
               '**/workerRegistry-*.js',
               '**/analysisService-*.js',
            ],
            runtimeCaching: [
               {
                  urlPattern: ({ url }) =>
                     /\/assets\/(?:map\.worker|beatmap|workerRegistry|analysisService)-[^/]+\.js$/.test(
                        url.pathname,
                     ),
                  handler: 'CacheFirst',
                  options: {
                     cacheName: 'map-worker-chunks',
                     // Hashed code is identical for page fetches and worker module requests.
                     matchOptions: { ignoreVary: true },
                     expiration: {
                        maxEntries: 8,
                        maxAgeSeconds: 60 * 60 * 24 * 365,
                     },
                     cacheableResponse: { statuses: [0, 200] },
                  },
               },
            ],
         },
      }),
   ],
   css: {
      modules: {
         generateScopedName: command === 'build' ? 'm[hash:base64:6]' : undefined,
      },
      preprocessorOptions: { scss: { charset: false } },
   },
   worker: { format: 'es', plugins: () => [offlineWorkerAssetsPlugin()] },
   base: '/BeatSaber-MapCheck/',
}));
