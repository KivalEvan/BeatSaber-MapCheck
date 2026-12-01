import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareOfflineAssets } from '../../../src/core/pwa/offline.ts';

vi.mock('../../../src/worker/map.worker.ts?worker&url', () => ({
   default: '/BeatSaber-MapCheck/assets/map.worker-current.js',
}));

const origin = 'https://example.test';
const base = '/BeatSaber-MapCheck/';
const entry = 'assets/map.worker-current.js';
const chunks = ['assets/analysisService-current.js', 'assets/workerRegistry-current.js'];
const urls = [entry, ...chunks].map((file) => new URL(base + file, origin).href);
const cacheName = 'map-worker-chunks';

afterEach(() => {
   vi.unstubAllEnvs();
   vi.unstubAllGlobals();
});

function setupCache(runtime: Map<string, Response>, elsewhere: Map<string, Response>) {
   vi.stubEnv('PROD', true);
   vi.stubEnv('BASE_URL', base);
   vi.stubGlobal('window', { location: { origin }, setTimeout });
   vi.stubGlobal('navigator', { serviceWorker: { controller: {} } });
   vi.stubGlobal('caches', {
      match: async (url: string, options?: CacheQueryOptions & { cacheName?: string }) =>
         runtime.get(url) ?? (options?.cacheName === undefined ? elsewhere.get(url) : undefined),
      open: async (name: string) => {
         expect(name).toBe(cacheName);
         return {
            match: async (url: string) => runtime.get(url),
            put: async (url: string, response: Response) => {
               runtime.set(url, response);
            },
         };
      },
   });
   const requests: string[] = [];
   vi.stubGlobal('fetch', async (url: string) => {
      if (url.endsWith('/offline-worker-assets.json')) return Response.json({ entry, chunks });
      expect(urls).toContain(url);
      requests.push(url);
      return new Response(url);
   });
   return requests;
}

describe('preparing the current offline worker graph', () => {
   it.each(Array.from({ length: 1 << urls.length }, (_, mask) => mask))(
      'fills missing entries in the serving cache from initial asset mask %i',
      async (mask) => {
         const existing = urls.filter((_, index) => ((1 << index) & mask) !== 0);
         const missing = urls.filter((url) => !existing.includes(url));
         const runtime = new Map(existing.map((url) => [url, new Response(url)]));
         const oldEntry = new URL(base + entry.replace('-current', '-older'), origin).href;
         const stray = new Map([...urls, oldEntry].map((url) => [url, new Response(url)]));
         const requests = setupCache(runtime, stray);

         await prepareOfflineAssets();

         expect([...requests].sort()).toEqual(missing.sort());
         expect([...runtime.keys()].sort()).toEqual([...urls].sort());
      },
   );
});
