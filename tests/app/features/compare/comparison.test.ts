import { createInfo, createInfoBeatmap } from 'bsmap';
import { createRoot, flush } from 'solid-js';
import { afterEach, expect, it, vi } from 'vitest';
import { createComparison } from '../../../../src/app/features/compare/comparison.ts';
import type { ILoadSessionReady } from '../../../../src/core/load/contracts.ts';
import { DEFAULT_MAP_PARSE_OPTIONS } from '../../../../src/beatmap/loading/schemaCheck.ts';
import type { ITimeProcessorDto } from '../../../../src/beatmap/timeProcessor.ts';
import { DEFAULT_SETTINGS } from '../../../../src/core/settings/repository.ts';
import type { IGameplayDiff } from '../../../../src/types/gameplayDiff.ts';
import { MapWorkerClient } from '../../../../src/worker/client.ts';
import { compareGameplaySnapshots } from '../../../../src/worker/gameplayDiff.ts';
import type { IBeatmapDto } from '../../../../src/worker/protocol.ts';

const selection = { characteristic: 'Standard', difficulty: 'Easy' } as const;
const snapshot = { loadId: 'upload', selection, objects: [] };
const unchanged = compareGameplaySnapshots(snapshot, snapshot);
const timeProcessor: ITimeProcessorDto = { bpm: 120, _bpmChange: [], _timeScale: [], _offset: 0 };
const metadata = {
   info: createInfo({ audio: { bpm: 120 } }),
   beatmaps: (['Easy', 'Hard', 'Expert'] as const).map(
      (difficulty) =>
         ({
            info: createInfoBeatmap({ ...selection, difficulty }),
            timeProcessor,
         }) as IBeatmapDto,
   ),
   contributors: [],
   audioInfo: null,
   duration: null,
   nested: false,
};

let dispose: () => void;
afterEach(() => {
   dispose();
   vi.restoreAllMocks();
});

function openComparison(
   compareGameplay: Parameters<typeof createComparison>[0]['compareGameplay'],
) {
   const session: ILoadSessionReady = {
      kind: 'ready',
      id: 'baseline',
      message: '',
      map: {
         metadata: {
            ...metadata,
            source: {},
            bpm: { base: 120, minimum: 120, maximum: 120 },
            loadSettings: {
               load: { audio: false, cover: false, contributor: false },
               parse: DEFAULT_MAP_PARSE_OPTIONS,
            },
         },
         media: { audioDecoded: false },
      },
   };
   const model = createRoot((stop) => {
      dispose = stop;
      return createComparison({
         session: () => session,
         selection,
         settings: DEFAULT_SETTINGS,
         compareGameplay,
      });
   });
   flush();
   return model;
}

it('clears the upload and its results without starting a replacement worker', async () => {
   const client = MapWorkerClient.prototype;
   vi.spyOn(client, 'load').mockResolvedValue(metadata);
   vi.spyOn(client, 'gameplaySnapshot').mockResolvedValue(snapshot);
   const warmup = vi.spyOn(client, 'warmup').mockResolvedValue();
   const terminate = vi.spyOn(client, 'terminate');
   const model = openComparison(async () => unchanged);

   await model.loadUpload(new File(['map'], 'upload.zip'));
   await vi.waitFor(() => expect(model.comparison().kind).toBe('ready'));
   expect(model.upload()).toMatchObject({ kind: 'ready', filename: 'upload.zip' });

   model.clearUpload();
   flush();
   expect(model.upload()).toMatchObject({ kind: 'idle', filename: '' });
   expect(model.comparison().kind).toBe('idle');
   expect(warmup).not.toHaveBeenCalled();
   expect(terminate).toHaveBeenCalledOnce();
});

it('keeps the latest result when an aborted comparison finishes last', async () => {
   const first = Promise.withResolvers<IGameplayDiff>();
   const compare = vi
      .fn<MapWorkerClient['compareGameplay']>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(unchanged);
   const model = openComparison(compare);
   model.setSource('current');
   flush();
   expect(model.comparison().kind).toBe('running');

   model.setTargetKey(model.after().options[2].key);
   flush();
   expect(compare.mock.calls[0][1].aborted).toBe(true);
   expect(compare.mock.calls[1][0].target).toMatchObject({ selection: { difficulty: 'Expert' } });
   await vi.waitFor(() => expect(model.comparison().kind).toBe('ready'));
   const latest = model.comparison();
   first.resolve({ ...unchanged, beforeCount: 10 });
   await first.promise;
   flush();
   expect(model.comparison()).toBe(latest);
});
