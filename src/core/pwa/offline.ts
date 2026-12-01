import workerUrl from '../../worker/map.worker.ts?worker&url';
import { WORKER_ASSET_CACHE, WORKER_ASSET_PATH } from './workerAssets.mts';

const WORKER_ASSETS_URL = `${import.meta.env.BASE_URL}offline-worker-assets.json`;
const preparedEvents = new EventTarget();
let preparation: Promise<void> | undefined;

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
      !Array.isArray(manifest.chunks)
   )
      return null;
   const expectedEntry = new URL(workerUrl, window.location.origin).href;
   const base = new URL(import.meta.env.BASE_URL, window.location.origin);
   const files: readonly unknown[] = [manifest.entry, ...manifest.chunks];
   const urls = new Set<string>();
   try {
      for (const file of files) {
         if (typeof file !== 'string') return null;
         const url = new URL(file, base);
         if (
            !url.href.startsWith(base.href) ||
            url.search ||
            url.hash ||
            !WORKER_ASSET_PATH.test(url.pathname)
         )
            return null;
         urls.add(url.href);
      }
   } catch {
      return null;
   }
   return urls.values().next().value === expectedEntry ? [...urls] : null;
}

function waitForController(): Promise<ServiceWorker> {
   const serviceWorker = navigator.serviceWorker;
   const controller = serviceWorker.controller;
   if (controller) return Promise.resolve(controller);
   return new Promise((resolve, reject) => {
      const cleanup = () => {
         clearTimeout(timeout);
         serviceWorker.removeEventListener('controllerchange', onControllerChange);
      };
      const onControllerChange = () => {
         const controller = serviceWorker.controller;
         if (!controller) return;
         cleanup();
         resolve(controller);
      };
      const timeout = window.setTimeout(() => {
         cleanup();
         reject(new Error('Offline support is not active yet. Reload and try again.'));
      }, 5_000);
      serviceWorker.addEventListener('controllerchange', onControllerChange);
      onControllerChange();
   });
}

export function canPrepareOfflineAssets(): boolean {
   return import.meta.env.PROD && 'caches' in globalThis && 'serviceWorker' in navigator;
}

async function isOfflinePrepared(): Promise<boolean> {
   const controller = navigator.serviceWorker.controller;
   if (!controller) return false;
   try {
      const urls = await currentWorkerAssets();
      if (!urls) return false;
      const matches = await Promise.all(
         urls.map((url) => caches.match(url, { cacheName: WORKER_ASSET_CACHE, ignoreVary: true })),
      );
      return navigator.serviceWorker.controller === controller && matches.every(Boolean);
   } catch {
      return false;
   }
}

export function watchOfflineReadiness(onReady: (ready: boolean) => void): () => void {
   let revision = 0;
   const refresh = () => {
      const current = ++revision;
      void isOfflinePrepared().then((ready) => {
         if (current === revision) onReady(ready);
      });
   };
   const onPrepared = () => {
      revision++;
      onReady(true);
   };
   const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refresh();
   };
   navigator.serviceWorker.addEventListener('controllerchange', refresh);
   document.addEventListener('visibilitychange', onVisibilityChange);
   preparedEvents.addEventListener('prepared', onPrepared);
   refresh();
   return () => {
      revision++;
      navigator.serviceWorker.removeEventListener('controllerchange', refresh);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      preparedEvents.removeEventListener('prepared', onPrepared);
   };
}

/** Loads and caches this build's worker chunks. Concurrent callers share the same preparation. */
export function prepareOfflineAssets(): Promise<void> {
   return (preparation ??= downloadOfflineAssets().finally(() => {
      preparation = undefined;
   }));
}

async function downloadOfflineAssets(): Promise<void> {
   if (!canPrepareOfflineAssets()) {
      throw new Error('Offline preparation is unavailable in this browser.');
   }
   const serviceWorker = await waitForController();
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
      if (navigator.serviceWorker.controller !== serviceWorker) {
         throw new Error('Offline support changed during preparation. Try again.');
      }
      preparedEvents.dispatchEvent(new Event('prepared'));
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
