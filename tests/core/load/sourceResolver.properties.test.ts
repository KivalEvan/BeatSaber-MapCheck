import { afterEach, expect, it, vi } from 'vitest';
import type { MapSource } from '../../../src/core/load/contracts.ts';
import { resolveMapSource } from '../../../src/core/load/sourceResolver.ts';

type DownloadProgress = Pick<ProgressEvent, 'loaded' | 'total' | 'lengthComputable'>;

function mockDownloads(
   responses: ReadonlyMap<string, unknown>,
   progressByUrl?: ReadonlyMap<string, DownloadProgress>,
) {
   const routes: string[] = [];
   class MapRequest {
      private url = '';
      private aborted = false;
      readonly status = 200;
      response: unknown;
      onabort?: () => void;
      onload?: () => void;
      onprogress?: (progress: DownloadProgress) => void;

      open(_: string, url: string) {
         this.url = url;
         routes.push(url);
      }

      abort() {
         this.aborted = true;
         this.onabort?.();
      }

      send() {
         if (!responses.has(this.url)) throw new Error(`Unexpected map download ${this.url}`);
         this.response = responses.get(this.url);
         if (this.response instanceof ArrayBuffer) {
            const size = this.response.byteLength;
            this.onprogress?.(
               progressByUrl?.get(this.url) ?? {
                  loaded: size,
                  total: size,
                  lengthComputable: true,
               },
            );
         }
         if (!this.aborted) this.onload?.();
      }
   }
   vi.stubGlobal('XMLHttpRequest', MapRequest);
   return routes;
}

afterEach(() => vi.unstubAllGlobals());

it.each(['f', '0aB915'])('downloads the metadata version for map ID %s', async (id) => {
   const archive = new Uint8Array([id.length]).buffer;
   const lookup = `https://api.beatsaver.com/maps/id/${id}`;
   const download = `https://cdn.example.test/versions/${id}-current.zip`;
   const routes = mockDownloads(
      new Map<string, unknown>([
         [
            lookup,
            {
               versions: [
                  { downloadURL: 'https://cdn.example.test/previous.zip' },
                  { downloadURL: download },
               ],
            },
         ],
         [download, archive],
      ]),
   );
   for (const source of [
      { kind: 'id', id },
      { kind: 'id', id: ` !bsr ${id} ` },
      { kind: 'url', url: `https://www.beatsaver.com/maps/${id}?from=search#reviews` },
   ] satisfies MapSource[]) {
      const onProgress = vi.fn();
      await expect(
         resolveMapSource(source, new AbortController().signal, onProgress),
      ).resolves.toEqual({
         archive,
         mapId: id,
         mapLink: `https://beatsaver.com/maps/${id}`,
      });
      expect(routes.splice(0)).toEqual([lookup, download]);
      expect(onProgress).toHaveBeenCalledExactlyOnceWith({ loaded: 1, total: 1 });
   }
});

it('selects the revision matching the requested hash instead of the first or latest revision', async () => {
   const index = 1;
   const hash = 'ab0123456789abcdef01'.repeat(2);
   const lookup = `https://api.beatsaver.com/maps/hash/${hash}`;
   const archive = new Uint8Array([index]).buffer;
   const versions = Array.from({ length: 3 }, (_, i) => ({
      hash: i === index ? hash.toUpperCase() : String(i).repeat(40),
      downloadURL: `https://cdn.example.test/revision-${i}.zip`,
   }));
   const download = versions[index].downloadURL;
   const routes = mockDownloads(
      new Map<string, unknown>([
         [lookup, { versions }],
         [download, archive],
      ]),
   );
   await expect(
      resolveMapSource({ kind: 'hash', hash }, new AbortController().signal, () => {}),
   ).resolves.toEqual({ archive });
   expect(routes).toEqual([lookup, download]);
});

it('downloads direct URLs and local inputs without a BeatSaver lookup', async () => {
   const archive = new Uint8Array([1, 2]).buffer;
   const directUrl = 'https://archives.example.test/maps/abcdef/fixture.bsl?slot=2';
   const proxied = `https://cors.bsmg.dev/${directUrl}`;
   const routes = mockDownloads(new Map([[proxied, archive]]));
   const signal = new AbortController().signal;
   const onProgress = vi.fn();
   await expect(
      resolveMapSource(
         { kind: 'url', url: directUrl.replace('https:', 'http:') },
         signal,
         onProgress,
      ),
   ).resolves.toEqual({ archive, mapLink: directUrl });
   for (const extension of ['zip', 'bsl']) {
      const file = new File([archive], `fixture.${extension}`);
      await expect(resolveMapSource({ kind: 'file', file }, signal, onProgress)).resolves.toEqual({
         archive,
      });
   }
   await expect(
      resolveMapSource({ kind: 'id', id: 'abcdef0' }, signal, onProgress),
   ).rejects.toThrow('Invalid ID');
   expect(routes).toEqual([proxied]);
});

it('accepts a 100 MB download and rejects a download one byte larger', async () => {
   const limit = 100_000_000;
   const atLimit = 'https://archives.example.test/at-limit.zip';
   const overLimit = 'https://archives.example.test/over-limit.zip';
   const proxy = 'https://cors.bsmg.dev/';
   // Simulate the download sizes without allocating large buffers.
   const sizedArchive = (size: number) =>
      Object.defineProperty(new ArrayBuffer(0), 'byteLength', { value: size });
   const accepted = sizedArchive(limit);
   mockDownloads(
      new Map([
         [proxy + atLimit, accepted],
         [proxy + overLimit, sizedArchive(limit + 1)],
      ]),
   );
   const signal = new AbortController().signal;
   const onProgress = vi.fn();

   const loaded = await resolveMapSource({ kind: 'url', url: atLimit }, signal, onProgress);
   expect(loaded.archive).toBe(accepted);
   expect(onProgress).toHaveBeenCalledExactlyOnceWith({ loaded: limit, total: limit });
   onProgress.mockClear();

   await expect(
      resolveMapSource({ kind: 'url', url: overLimit }, signal, onProgress),
   ).rejects.toThrow('Map archive exceeds the 100 MB limit.');
   expect(onProgress).not.toHaveBeenCalled();
});

it('only uses a computable progress total to reject an unfinished download', async () => {
   const url = 'https://archives.example.test/map.zip';
   const requestUrl = `https://cors.bsmg.dev/${url}`;
   const archive = new Uint8Array([1]).buffer;
   const signal = new AbortController().signal;
   const source = { kind: 'url', url } as const;
   const onProgress = vi.fn();
   const progress = { loaded: 1, total: 100_000_001, lengthComputable: false };
   const responses = new Map([[requestUrl, archive]]);
   mockDownloads(responses, new Map([[requestUrl, progress]]));

   await expect(resolveMapSource(source, signal, onProgress)).resolves.toMatchObject({ archive });

   mockDownloads(responses, new Map([[requestUrl, { ...progress, lengthComputable: true }]]));
   await expect(resolveMapSource(source, signal, onProgress)).rejects.toThrow(
      'Map archive exceeds the 100 MB limit.',
   );
   expect(onProgress).toHaveBeenCalledExactlyOnceWith({ loaded: 1, total: 100_000_001 });
});
