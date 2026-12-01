import { createInfo, createInfoBeatmap } from 'bsmap';
import { serializeInfo } from 'bsmap/schema/v2';
import { strToU8, zipSync } from 'fflate';
import { expect, it, vi } from 'vitest';
import { LoadCoordinator } from '../../../src/core/load/coordinator.ts';
import { prepareMapArchive } from '../../../src/beatmap/loading/prepare.ts';
import { MapWorkerClient } from '../../../src/worker/client.ts';

function archive(sidecar: number): ArrayBuffer {
   const info = createInfo({
      audio: { bpm: 120, filename: 'Song.ogg' },
      difficulties: [
         createInfoBeatmap({
            characteristic: 'Standard',
            difficulty: 'Easy',
            filename: 'Easy.dat',
            njs: 10,
         }),
      ],
   });
   const json = (value: unknown) => strToU8(JSON.stringify(value));
   return zipSync({
      'Info.dat': json(serializeInfo(info)),
      'Easy.dat': json({ version: '3.0.0', colorNotes: [{ b: 1, c: 0, x: 1, y: 0, d: 1 }] }),
      'BPMInfo.dat': json({
         _songFrequency: 44100,
         _songSampleCount: sidecar * 44100,
         _regions: [{ _startBeat: 0, _endBeat: 2, _startSampleIndex: 0, _endSampleIndex: 44100 }],
      }),
      'Song.ogg': Uint8Array.of(1),
   }).buffer;
}

it.each(['decode-first', 'timing-first'])(
   'keeps decoded audio ahead of timing fallback when %s',
   async (order) => {
      for (const [sidecarDuration, audioDuration] of [
         [7, 13],
         [19, 5],
         [29, 37],
         [43, 31],
      ]) {
         for (const succeeds of [true, false]) {
            const decode = Promise.withResolvers<{ duration: number }>();
            const closed = Promise.withResolvers<void>();
            const initialMetadata = Promise.withResolvers<number | null>();
            vi.stubGlobal(
               'AudioContext',
               class {
                  decodeAudioData() {
                     return decode.promise;
                  }
                  async close() {
                     closed.resolve();
                  }
               },
            );
            const finishDecoding = () =>
               succeeds
                  ? decode.resolve({ duration: audioDuration })
                  : decode.reject(new Error('decode failed'));
            const workerClient = new MapWorkerClient();
            vi.spyOn(workerClient, 'load').mockImplementation(
               async (bytes, options, _signal, _loadId, callbacks) => {
                  const map = await prepareMapArchive(bytes, options, {
                     onProgress() {},
                     onAudio: (audio) => callbacks?.onAudio?.(audio),
                  });
                  if (order === 'decode-first') {
                     finishDecoding();
                     await closed.promise;
                  }
                  return { ...map, beatmaps: [] };
               },
            );
            const prepareAnalysis = vi.fn(async () => {});
            const coordinator = new LoadCoordinator({
               getSettings: () => ({
                  load: { audio: true, cover: false, contributor: false },
                  parse: { sorting: true, dataCheck: false, dataError: true },
               }),
               workerClient,
               prepareAnalysis,
            });
            coordinator.subscribe(({ session }) => {
               if (session.kind === 'loading' && session.metadata)
                  initialMetadata.resolve(session.metadata.duration);
            });
            try {
               const loading = coordinator.load({
                  kind: 'arrayBuffer',
                  archive: archive(sidecarDuration),
               });
               expect(
                  await Promise.race([initialMetadata.promise, loading.then(() => undefined)]),
               ).toBe(sidecarDuration);
               if (order === 'timing-first') finishDecoding();
               const map = await loading;
               expect(map?.metadata.duration).toBe(succeeds ? audioDuration : sidecarDuration);
               expect(map?.media.audioDecoded).toBe(succeeds);
               expect(prepareAnalysis).toHaveBeenCalledExactlyOnceWith(map, expect.anything());
               expect(coordinator.snapshot().session).toMatchObject({ kind: 'ready', map });
            } finally {
               coordinator.dispose();
               vi.unstubAllGlobals();
            }
         }
      }
   },
);
