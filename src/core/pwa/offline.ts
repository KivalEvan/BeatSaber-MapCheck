import workerUrl from '../../worker/map.worker.ts?worker&url';

interface IWorkerAssets {
   readonly entry: string;
   readonly chunks: readonly string[];
}

const WORKER_ASSET_CACHE = 'map-worker-chunks';
const WORKER_ASSETS_URL = `${import.meta.env.BASE_URL}offline-worker-assets.json`;

async function currentWorkerAssets(
   signal: AbortSignal = AbortSignal.timeout(5_000),
): Promise<readonly string[] | null> {
   const response = await fetch(WORKER_ASSETS_URL, { signal });
   if (!response.ok) return null;
   const manifest: unknown = await response.json();
   if (
      !manifest ||
      typeof manifest !== 'object' ||
      !('entry' in manifest) ||
      !('chunks' in manifest) ||
      typeof manifest.entry !== 'string' ||
      !Array.isArray(manifest.chunks) ||
      !manifest.chunks.every((chunk: unknown) => typeof chunk === 'string')
   )
      return null;
   const { entry, chunks } = manifest as IWorkerAssets;
   const expectedEntry = new URL(workerUrl, window.location.origin).href;
   const base = new URL(import.meta.env.BASE_URL, window.location.origin);
   if (new URL(entry, base).href !== expectedEntry) return null;
   return [entry, ...chunks].map((file) => new URL(file, base).href);
}

function waitForController(): Promise<void> {
   const serviceWorker = navigator.serviceWorker;
   if (serviceWorker.controller) return Promise.resolve();
   return new Promise((resolve, reject) => {
      const cleanup = () => {
         clearTimeout(timeout);
         serviceWorker.removeEventListener('controllerchange', onControllerChange);
      };
      const onControllerChange = () => {
         if (!serviceWorker.controller) return;
         cleanup();
         resolve();
      };
      const timeout = window.setTimeout(() => {
         cleanup();
         reject(new Error('Offline support is not active yet. Reload and try again.'));
      }, 5_000);
      serviceWorker.addEventListener('controllerchange', onControllerChange);
      onControllerChange();
   });
}

/** Reports whether the controlling service worker has cached this build's worker chunk graph. */
export async function isOfflinePrepared(): Promise<boolean> {
   if (
      !('caches' in globalThis) ||
      !('serviceWorker' in navigator) ||
      !navigator.serviceWorker.controller
   )
      return false;
   try {
      const urls = await currentWorkerAssets();
      if (!urls) return false;
      const matches = await Promise.all(
         urls.map((url) => caches.match(url, { cacheName: WORKER_ASSET_CACHE, ignoreVary: true })),
      );
      return matches.every(Boolean);
   } catch {
      return false;
   }
}

/** Loads and caches this build's worker chunks; rejects if offline support is unavailable. */
export async function prepareOfflineAssets(): Promise<void> {
   if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
      throw new Error('Offline preparation is available in the production application.');
   }
   await waitForController();
   const controller = new AbortController();
   const timeout = window.setTimeout(() => controller.abort(), 30_000);
   try {
      const urls = await currentWorkerAssets(controller.signal);
      if (!urls) throw new Error('Offline assets are out of date. Reload and try again.');
      const cache = await caches.open(WORKER_ASSET_CACHE);
      await Promise.all(
         urls.map(async (url) => {
            if (await cache.match(url, { ignoreVary: true })) return;
            const response = await fetch(url, { signal: controller.signal });
            if (!response.ok)
               throw new Error('An offline asset could not be downloaded. Try again.');
            await cache.put(url, response);
         }),
      );
   } catch (error) {
      if (controller.signal.aborted)
         throw new Error('Offline preparation timed out. Check your connection and try again.');
      if (error instanceof TypeError)
         throw new Error(
            'Offline assets could not be downloaded. Check your connection and try again.',
            { cause: error },
         );
      throw error;
   } finally {
      clearTimeout(timeout);
      controller.abort();
   }
}
