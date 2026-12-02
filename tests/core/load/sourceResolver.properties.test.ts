import { afterEach, expect, it, vi } from 'vitest';
import type { MapSource } from '../../../src/core/load/contracts.ts';
import { resolveMapSource } from '../../../src/core/load/sourceResolver.ts';

function mockDownloads(responses: ReadonlyMap<string, unknown>) {
   const routes: string[] = [];
   class MapRequest {
      private url = '';
      readonly status = 200;
      response: unknown;
      onload?: () => void;
      onprogress?: (progress: { loaded: number; total: number; lengthComputable: boolean }) => void;

      open(_: string, url: string) {
         this.url = url;
         routes.push(url);
      }

      send() {
         if (!responses.has(this.url)) throw new Error(`Unexpected map download ${this.url}`);
         this.response = responses.get(this.url);
         if (this.response instanceof ArrayBuffer) {
            const size = this.response.byteLength;
            this.onprogress?.({ loaded: size, total: size, lengthComputable: true });
         }
         this.onload?.();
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
