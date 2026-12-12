import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';
import { VitePWA } from 'vite-plugin-pwa';
import {
   WORKER_ASSET_CACHE,
   WORKER_ASSET_CACHE_ENTRIES,
   WORKER_ASSET_GLOBS,
   WORKER_ASSET_PATH,
} from './src/core/pwa/workerAssets.mts';

const base = '/BeatSaber-MapCheck/';

function offlineWorkerAssetsPlugin() {
   return {
      name: 'offline-worker-assets',
      generateBundle(_options, bundle) {
         const chunks = Object.values(bundle).filter((output) => output.type === 'chunk');
         for (const chunk of chunks) {
            const definition = chunk.moduleIds.find((id) => id.endsWith('.definition.ts'));
            if (definition) {
               this.error(`Check controls from ${definition} reached the map worker.`);
            }
         }
         const entry = chunks.find(
            (chunk) =>
               chunk.isEntry &&
               chunk.facadeModuleId?.replaceAll('\\', '/').endsWith('/src/worker/map.worker.ts'),
         );
         if (!entry) this.error('The offline worker manifest has no map worker entry.');
         if (
            chunks.length > WORKER_ASSET_CACHE_ENTRIES ||
            chunks.some(({ fileName }) => !WORKER_ASSET_PATH.test(`/${fileName}`))
         ) {
            this.error('The map worker build does not fit its offline cache routing or capacity.');
         }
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

function appWorkerBoundaryPlugin() {
   const sharedWorkerModules = new Set(['client.ts', 'packedLocations.ts', 'protocol.ts']);
   return {
      name: 'app-worker-boundary',
      apply: 'build',
      generateBundle(_options, bundle) {
         for (const chunk of Object.values(bundle)) {
            if (chunk.type !== 'chunk') continue;
            for (const id of chunk.moduleIds) {
               const path = id.replaceAll('\\', '/');
               if (path.includes('?')) continue;
               const workerModule = path.match(/\/src\/worker\/(.+)$/)?.[1];
               const checkModule = path.match(/\/src\/checks\/(.+)$/)?.[1];
               const workerOnlyCheck =
                  checkModule === 'analysisService.ts' ||
                  checkModule === 'workerRegistry.ts' ||
                  (checkModule?.includes('/') && !checkModule.endsWith('.definition.ts'));
               if ((workerModule && !sharedWorkerModules.has(workerModule)) || workerOnlyCheck) {
                  this.error(
                     `Worker-only module ${path} reached the page chunk ${chunk.fileName}.`,
                  );
               }
            }
         }
      },
   };
}

export default defineConfig(({ command }) => ({
   test: { environment: 'node' },
   plugins: [
      appWorkerBoundaryPlugin(),
      solid(),
      VitePWA({
         base,
         scope: base,
         registerType: 'prompt',
         injectRegister: false,
         manifest: {
            name: 'Beat Saber Map Check',
            short_name: 'Map Check',
            description: 'An extensive Beat Saber map overview by @kivalevan.',
            theme_color: '#dd0000',
            background_color: '#151515',
            display: 'standalone',
            start_url: base,
            scope: base,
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
            globIgnores: WORKER_ASSET_GLOBS,
            runtimeCaching: [
               {
                  urlPattern: WORKER_ASSET_PATH,
                  handler: 'CacheFirst',
                  options: {
                     cacheName: WORKER_ASSET_CACHE,
                     // Hashed code is identical for page fetches and worker module requests.
                     matchOptions: { ignoreVary: true },
                     expiration: {
                        maxEntries: WORKER_ASSET_CACHE_ENTRIES,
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
   base,
}));
