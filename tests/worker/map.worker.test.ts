// @vitest-environment jsdom

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IAnalysisRequest } from '../../src/checks/analysisService';
import type {
   AnalysisWorkerRequest,
   IAnalysisWorkerComplete,
   IAnalysisWorkerError,
   IAnalysisWorkerProgress,
   IAnalysisWorkerRequest,
} from '../../src/worker/analysisProtocol';
import type {
   IMapWorkerAudio,
   IMapWorkerError,
   IMapWorkerLoadRequest,
   IMapWorkerRequest,
   IMapWorkerPrepared,
   MapWorkerResponse,
} from '../../src/worker/protocol';
import type { IAnalysisProgress, IAnalysisSnapshot } from '../../src/types/checks/contracts';
import { fallbackSelection } from '../../src/app/selection';

type LoadModule = typeof import('../../src/beatmap/loading/index');

const LOAD_OPTIONS = {
   load: { audio: true, cover: false, contributor: false },
   parse: { sorting: false, dataCheck: false, dataError: true },
} as const;

interface PostedMessage {
   readonly message: unknown;
   readonly transfer?: readonly Transferable[];
}

interface WorkerHarness {
   readonly messages: PostedMessage[];
   dispatch(request: IMapWorkerRequest | AnalysisWorkerRequest): void;
   waitFor<T>(predicate: (message: unknown) => message is T): Promise<T>;
   cleanup(): void;
}

interface Deferred<T> {
   readonly promise: Promise<T>;
   readonly resolve: (value: T) => void;
   readonly reject: (reason?: unknown) => void;
}

function deferred<T>(): Deferred<T> {
   let resolve!: (value: T) => void;
   let reject!: (reason?: unknown) => void;
   const promise = new Promise<T>((fulfill, fail) => {
      resolve = fulfill;
      reject = fail;
   });
   return { promise, resolve, reject };
}

function archiveFor(title: string, audio: readonly number[] = [1, 2, 3]): ArrayBuffer {
   const info = {
      _version: '2.0.0',
      _songName: title,
      _songSubName: '',
      _songAuthorName: 'Map Check',
      _levelAuthorName: 'Map Check',
      _beatsPerMinute: 120,
      _songTimeOffset: 0,
      _shuffle: 0,
      _shufflePeriod: 0.5,
      _previewStartTime: 0,
      _previewDuration: 10,
      _songFilename: `${title}.ogg`,
      _coverImageFilename: '',
      _environmentName: 'DefaultEnvironment',
      _songImageFilename: '',
      _difficultyBeatmapSets: [
         {
            _beatmapCharacteristicName: 'Standard',
            _difficultyBeatmaps: [
               {
                  _difficulty: 'Easy',
                  _difficultyRank: 1,
                  _beatmapFilename: 'Easy.dat',
                  _noteJumpMovementSpeed: 10,
                  _noteJumpStartBeatOffset: 0,
               },
            ],
         },
      ],
   };
   const difficulty = { _version: '2.0.0', _notes: [], _obstacles: [], _events: [] };
   const bytes = zipSync({
      'Info.dat': strToU8(JSON.stringify(info)),
      'Easy.dat': strToU8(JSON.stringify(difficulty)),
      [`${title}.ogg`]: new Uint8Array(audio),
   });
   return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function loadRequest(
   requestId: string,
   loadId: string,
   archive: ArrayBuffer,
): IMapWorkerLoadRequest {
   return {
      type: 'load',
      requestId,
      loadId,
      archive,
      options: LOAD_OPTIONS,
   };
}

function informationRequest(requestId: string): IMapWorkerRequest {
   return {
      type: 'information',
      requestId,
      characteristic: 'Standard',
      difficulty: 'Easy',
      rounding: 2,
      duration: null,
   };
}

function analysisRequest(requestId: string, loadId: string): IAnalysisWorkerRequest {
   return {
      type: 'analyze',
      requestId,
      parameters: { test: { enabled: true } },
      scope: 'general',
      run: { loadId, runId: `run-${requestId}`, scope: 'general' },
      audioDuration: null,
      load: {
         nestedZip: false,
         audio: { requested: true, loaded: true, source: 'audio.ogg' },
         cover: { requested: false, loaded: false, source: null },
      },
      facts: { date: { day: 1, month: 1 }, aprilFooled: 0 },
   };
}

function isMessageOfType<T extends { type: string }>(type: T['type']) {
   return (message: unknown): message is T =>
      typeof message === 'object' && message !== null && 'type' in message && message.type === type;
}

async function flushMicrotasks(): Promise<void> {
   for (let index = 0; index < 20; index++) await Promise.resolve();
}

function delayLoad(title: string, errorMessage?: string): Deferred<void> {
   const gate = deferred<void>();
   vi.doMock('../../src/beatmap/loading/index.ts', async () => {
      const actual = await vi.importActual<LoadModule>('../../src/beatmap/loading/index.ts');
      return {
         ...actual,
         extractInfoWithVersion: (...args: Parameters<LoadModule['extractInfoWithVersion']>) =>
            actual.extractInfoWithVersion(...args).then(async (extracted) => {
               if (extracted.info.song.title === title) {
                  await gate.promise;
                  if (errorMessage) throw new Error(errorMessage);
               }
               return extracted;
            }),
      };
   });
   return gate;
}

async function createWorkerHarness(): Promise<WorkerHarness> {
   const messages: PostedMessage[] = [];
   const waiters = new Set<{
      readonly predicate: (message: unknown) => boolean;
      readonly resolve: (message: never) => void;
   }>();
   const messageListeners: EventListenerOrEventListenerObject[] = [];
   const originalAddEventListener = globalThis.addEventListener;
   const originalRemoveEventListener = globalThis.removeEventListener;
   const originalPostMessage = globalThis.postMessage;
   const addEventListener = originalAddEventListener.bind(globalThis);
   const removeEventListener = originalRemoveEventListener.bind(globalThis);

   Object.defineProperty(globalThis, 'postMessage', {
      configurable: true,
      writable: true,
      value: (message: unknown, transfer?: readonly Transferable[]) => {
         messages.push({ message, transfer });
         for (const waiter of waiters) {
            if (waiter.predicate(message)) {
               waiters.delete(waiter);
               waiter.resolve(message as never);
            }
         }
      },
   });
   Object.defineProperty(globalThis, 'addEventListener', {
      configurable: true,
      writable: true,
      value: (
         type: string,
         listener: EventListenerOrEventListenerObject,
         options?: boolean | AddEventListenerOptions,
      ) => {
         if (type === 'message') messageListeners.push(listener);
         addEventListener(type, listener, options);
      },
   });

   await import('../../src/worker/map.worker.ts');

   return {
      messages,
      dispatch(request) {
         globalThis.dispatchEvent(new MessageEvent('message', { data: request }));
      },
      waitFor<T>(predicate: (message: unknown) => message is T): Promise<T> {
         const current = messages.find((entry) => predicate(entry.message));
         if (current) return Promise.resolve(current.message as T);
         return new Promise<T>((resolve) => {
            waiters.add({ predicate, resolve: resolve as (message: never) => void });
         });
      },
      cleanup() {
         waiters.clear();
         for (const listener of messageListeners) removeEventListener('message', listener);
         Object.defineProperty(globalThis, 'addEventListener', {
            configurable: true,
            writable: true,
            value: originalAddEventListener,
         });
         Object.defineProperty(globalThis, 'postMessage', {
            configurable: true,
            writable: true,
            value: originalPostMessage,
         });
      },
   };
}

const preparedFor =
   (requestId: string) =>
   (message: unknown): message is IMapWorkerPrepared =>
      isMessageOfType<IMapWorkerPrepared>('prepared')(message) && message.requestId === requestId;

const responseFor =
   (requestId: string) =>
   (message: unknown): message is MapWorkerResponse =>
      typeof message === 'object' &&
      message !== null &&
      'requestId' in message &&
      message.requestId === requestId;

describe('map worker lifecycle', () => {
   let harness: WorkerHarness | undefined;

   afterEach(() => {
      harness?.cleanup();
      harness = undefined;
      vi.doUnmock('../../src/beatmap/loading/index.ts');
      vi.doUnmock('../../src/checks/analysisService.ts');
      vi.doUnmock('../../src/checks/workerRegistry.ts');
      vi.resetModules();
      vi.restoreAllMocks();
   });

   it('keeps single-load progress, audio, and prepared behavior', async () => {
      harness = await createWorkerHarness();
      harness.dispatch(loadRequest('load-request', 'load-1', archiveFor('Single', [7, 8, 9])));

      const prepared = await harness.waitFor(preparedFor('load-request'));
      const audio = harness.messages.find(
         (entry) =>
            typeof entry.message === 'object' &&
            entry.message !== null &&
            'type' in entry.message &&
            entry.message.type === 'audio',
      );
      const progress = harness.messages.filter(
         (entry) =>
            typeof entry.message === 'object' &&
            entry.message !== null &&
            'type' in entry.message &&
            entry.message.type === 'progress' &&
            'percentage' in entry.message,
      );

      expect(progress.length).toBeGreaterThan(0);
      expect(progress.every((entry) => responseFor('load-request')(entry.message))).toBe(true);
      expect(audio?.message).toMatchObject({ type: 'audio', requestId: 'load-request' });
      expect([...new Uint8Array((audio?.message as { audio: ArrayBuffer }).audio)]).toEqual([
         7, 8, 9,
      ]);
      expect(prepared.data.info.song.title).toBe('Single');
      expect(
         harness.messages.filter((entry) => preparedFor('load-request')(entry.message)),
      ).toHaveLength(1);
      expect(
         harness.messages.some(
            (entry) =>
               responseFor('load-request')(entry.message) &&
               (entry.message as { type: string }).type === 'error',
         ),
      ).toBe(false);
   });

   it.each(['Map/', 'Map Pack 日本語/'])(
      'loads resources relative to the selected Info folder %s',
      async (folder) => {
         harness = await createWorkerHarness();
         const source = unzipSync(new Uint8Array(archiveFor('Nested', [7, 8, 9])));
         for (const [filename, seconds] of [
            ['Info.dat', 3],
            ['info.json', 5],
         ] as const) {
            const timing = (duration: number) =>
               strToU8(
                  JSON.stringify({
                     _songFrequency: 44100,
                     _songSampleCount: duration * 44100,
                     _regions: [
                        {
                           _startBeat: 0,
                           _endBeat: 2,
                           _startSampleIndex: 0,
                           _endSampleIndex: 44100,
                        },
                     ],
                  }),
               );
            const correct = {
               [folder + filename]: source['Info.dat'],
               [folder + 'Easy.dat']: source['Easy.dat'],
               [folder + 'Nested.ogg']: source['Nested.ogg'],
               [folder + 'BPMInfo.dat']: timing(seconds),
            };
            // A same-name root resource must not shadow a file declared by nested Info.
            const decoys = {
               'Easy.dat': strToU8('{"version":"3.0.0"}'),
               'Nested.ogg': Uint8Array.of(1),
               'BPMInfo.dat': timing(7),
            };
            for (const decoysFirst of [false, true]) {
               const archive = zipSync(
                  decoysFirst ? { ...decoys, ...correct } : { ...correct, ...decoys },
               );
               const requestId = `${filename}-${decoysFirst}`;
               harness.dispatch(
                  loadRequest(requestId, requestId, archive.slice().buffer as ArrayBuffer),
               );
               const response = await harness.waitFor(
                  (message): message is MapWorkerResponse =>
                     responseFor(requestId)(message) &&
                     (message.type === 'prepared' || message.type === 'error'),
               );
               expect(
                  response,
                  response.type === 'error' ? response.error.message : requestId,
               ).toMatchObject({
                  type: 'prepared',
                  data: {
                     nested: true,
                     audioInfo: { duration: seconds, bpm: [{ time: 0, bpm: 120 }] },
                     beatmaps: [{ statsValues: { 'stats__table-settings-version': '2.0.0' } }],
                  },
               });
               const audio = harness.messages
                  .map(({ message }) => message)
                  .find(
                     (message): message is IMapWorkerAudio =>
                        responseFor(requestId)(message) && message.type === 'audio',
                  );
               expect(audio && [...new Uint8Array(audio.audio)]).toEqual([7, 8, 9]);
            }
         }
      },
   );

   it.each(['', 'First/'])(
      'keeps canonical Info precedence when the first candidate is in %s',
      async (preferredFolder) => {
         harness = await createWorkerHarness();
         const preferred = unzipSync(new Uint8Array(archiveFor('Preferred')));
         const other = unzipSync(new Uint8Array(archiveFor('Other')));
         const entries = (files: Record<string, Uint8Array>, folder: string) =>
            Object.fromEntries(Object.entries(files).map(([path, file]) => [folder + path, file]));
         const preferredFiles = {
            [preferredFolder + 'info.json']: other['Info.dat'],
            ...entries(preferred, preferredFolder),
         };
         const otherFiles = entries(other, 'Other/');
         for (const otherFirst of [false, true]) {
            const archive = zipSync(
               otherFirst
                  ? { ...otherFiles, ...preferredFiles }
                  : { ...preferredFiles, ...otherFiles },
            );
            const requestId = String(otherFirst);
            harness.dispatch(
               loadRequest(requestId, requestId, archive.slice().buffer as ArrayBuffer),
            );
            const response = await harness.waitFor(
               (message): message is MapWorkerResponse =>
                  responseFor(requestId)(message) &&
                  (message.type === 'prepared' || message.type === 'error'),
            );
            expect(response).toMatchObject({
               type: 'prepared',
               data: {
                  nested: Boolean(preferredFolder),
                  info: { song: { title: otherFirst && preferredFolder ? 'Other' : 'Preferred' } },
               },
            });
         }
      },
   );

   it.each([
      ['Map/', 'Lightshow.dat', 'AudioData.dat', 2],
      ['Map Pack 日本語/', 'Lighting/Lights.dat', 'Timing/AudioData.dat', 3],
   ] as const)(
      'uses v4 lightshow and audio timing sidecars from %s',
      async (folder, lightshowDataFilename, audioDataFilename, eventCount) => {
         harness = await createWorkerHarness();
         const bytes = (value: unknown) => strToU8(JSON.stringify(value));
         const info = {
            version: '4.0.0',
            song: { title: 'Nested v4', author: 'Map Check' },
            audio: { bpm: 120, songFilename: 'song.ogg', audioDataFilename },
            environmentNames: ['DefaultEnvironment'],
            difficultyBeatmaps: [
               {
                  characteristic: 'Standard',
                  difficulty: 'Easy',
                  beatmapDataFilename: 'Easy.dat',
                  lightshowDataFilename,
                  noteJumpMovementSpeed: 10,
               },
            ],
         };
         const lightshow = (count: number) =>
            bytes({
               version: '4.0.0',
               basicEvents: Array.from({ length: count }, (_, index) => ({ b: 2 + index, i: 0 })),
               basicEventsData: [{ t: 0, i: 1, f: 1 }],
            });
         const audioData = (seconds: number) =>
            bytes({
               songFrequency: 44100,
               songSampleCount: seconds * 44100,
               bpmData: [{ sb: 0, eb: 2, si: 0, ei: 44100 }],
            });
         const correct = {
            [folder + 'Info.dat']: bytes(info),
            [folder + 'Easy.dat']: bytes({
               version: '4.0.0',
               colorNotes: [{ b: 2, i: 0 }],
               colorNotesData: [{ c: 0, x: 0, y: 0, d: 1 }],
            }),
            [folder + 'song.ogg']: Uint8Array.of(1),
            [folder + lightshowDataFilename]: lightshow(eventCount),
            [folder + audioDataFilename]: audioData(8),
         };
         const decoys = {
            [lightshowDataFilename]: lightshow(1),
            [audioDataFilename]: audioData(10),
         };
         for (const decoysFirst of [false, true]) {
            const archive = zipSync(
               decoysFirst ? { ...decoys, ...correct } : { ...correct, ...decoys },
            );
            const requestId = String(decoysFirst);
            harness.dispatch(
               loadRequest(requestId, requestId, archive.slice().buffer as ArrayBuffer),
            );
            const response = await harness.waitFor(
               (message): message is MapWorkerResponse =>
                  responseFor(requestId)(message) &&
                  (message.type === 'prepared' || message.type === 'error'),
            );
            expect(response).toMatchObject({
               type: 'prepared',
               data: {
                  nested: true,
                  audioInfo: { duration: 8, bpm: [{ time: 0, bpm: 120 }] },
                  beatmaps: [{ stats: { basicEvents: { 0: { total: eventCount } } } }],
               },
            });
         }
      },
   );

   it.each(['Info.dat', 'info.dat', 'Info.json', 'info.json'])(
      'keeps the authored version as the first Information summary field in %s',
      async (filename) => {
         harness = await createWorkerHarness();

         for (const version of ['2.0.0', '2.1.0', '4.0.0', '4.0.1']) {
            const source = unzipSync(new Uint8Array(archiveFor('Versioned')));
            const legacyInfo = JSON.parse(strFromU8(source['Info.dat']));
            const info = version.startsWith('2.')
               ? { ...legacyInfo, _version: version }
               : {
                    version,
                    song: { title: 'Versioned', author: 'Map Check' },
                    audio: { bpm: 120, songFilename: 'Versioned.ogg' },
                    environmentNames: ['DefaultEnvironment'],
                    difficultyBeatmaps: [
                       {
                          characteristic: 'Standard',
                          difficulty: 'Easy',
                          beatmapDataFilename: 'Easy.dat',
                          noteJumpMovementSpeed: 10,
                       },
                    ],
                 };
            const prefix = filename.endsWith('.json') ? 'Map/' : '';
            const archive = zipSync({
               [prefix + filename]: strToU8(JSON.stringify(info)),
               [prefix + 'Easy.dat']: source['Easy.dat'],
               [prefix + 'Versioned.ogg']: source['Versioned.ogg'],
            });
            harness.dispatch(loadRequest(version, version, archive.slice().buffer as ArrayBuffer));
            const load = await harness.waitFor(
               (message): message is MapWorkerResponse =>
                  responseFor(version)(message) &&
                  (message.type === 'prepared' || message.type === 'error'),
            );
            expect(load.type).toBe('prepared');

            const requestId = `info-${version}`;
            harness.dispatch(informationRequest(requestId));
            const response = await harness.waitFor(responseFor(requestId));
            expect(response).toMatchObject({ type: 'information' });
            if (response.type !== 'information') throw new Error('Information request failed.');
            expect(response.data.summary?.fields[0]).toEqual({
               id: 'info__info-version',
               label: 'Info version',
               values: [{ value: version }],
            });
         }
      },
   );

   it('selects loaded difficulties after a lenient partial load while retaining original Info for checks', async () => {
      const snapshot: IAnalysisSnapshot = {
         loadId: 'partial-load',
         runId: 'run-partial-analysis',
         scope: 'general',
         general: [],
         difficulties: [],
         failures: [],
      };
      const analysisRequests: IAnalysisRequest[] = [];
      vi.doMock('../../src/checks/analysisService.ts', () => ({
         analyzeChecks: (request: IAnalysisRequest) => {
            analysisRequests.push(request);
            return Promise.resolve(snapshot);
         },
      }));
      vi.doMock('../../src/checks/workerRegistry.ts', () => ({ workerCheckRegistry: {} }));
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const files = unzipSync(new Uint8Array(archiveFor('Partial')));
      const info = JSON.parse(strFromU8(files['Info.dat']));
      const difficulties = info._difficultyBeatmapSets[0]._difficultyBeatmaps;
      difficulties.unshift({
         ...difficulties[0],
         _difficulty: 'Normal',
         _difficultyRank: 3,
         _beatmapFilename: 'Missing.dat',
      });
      files['Info.dat'] = strToU8(JSON.stringify(info));
      const archive = zipSync(files);
      const request = loadRequest(
         'partial-request',
         'partial-load',
         archive.buffer.slice(
            archive.byteOffset,
            archive.byteOffset + archive.byteLength,
         ) as ArrayBuffer,
      );
      request.options = { ...LOAD_OPTIONS, parse: { ...LOAD_OPTIONS.parse, dataError: false } };
      harness = await createWorkerHarness();
      harness.dispatch(request);

      const prepared = await harness.waitFor(preparedFor('partial-request'));
      expect(prepared.data.beatmaps.map((beatmap) => beatmap.info.difficulty)).toEqual(['Easy']);
      expect(prepared.data.info.difficulties.map((difficulty) => difficulty.difficulty)).toEqual([
         'Easy',
      ]);
      expect(
         fallbackSelection(prepared.data.info, { characteristic: null, difficulty: null }),
      ).toEqual({ characteristic: 'Standard', difficulty: 'Easy' });

      harness.dispatch(analysisRequest('partial-analysis', 'partial-load'));
      await harness.waitFor(
         (message): message is IAnalysisWorkerComplete =>
            isMessageOfType<IAnalysisWorkerComplete>('complete')(message) &&
            message.requestId === 'partial-analysis',
      );
      expect(analysisRequests).toHaveLength(1);
      expect(
         analysisRequests[0].contexts[0].info.difficulties.map(
            (difficulty) => difficulty.difficulty,
         ),
      ).toEqual(['Normal', 'Easy']);
   });

   it('suppresses every stale response when an older load finishes after a newer load', async () => {
      const oldLoad = delayLoad('Old');
      harness = await createWorkerHarness();
      harness.dispatch(loadRequest('old-request', 'old-load', archiveFor('Old', [1])));
      harness.dispatch(loadRequest('new-request', 'new-load', archiveFor('New', [2])));

      await harness.waitFor(preparedFor('new-request'));
      const messageCount = harness.messages.length;
      oldLoad.resolve(undefined);
      await flushMicrotasks();

      expect(
         harness.messages
            .slice(messageCount)
            .filter((entry) => responseFor('old-request')(entry.message)),
      ).toEqual([]);

      harness.dispatch(informationRequest('information-request'));
      const information = await harness.waitFor(responseFor('information-request'));
      expect(information).toMatchObject({
         type: 'information',
         data: {
            summary: {
               fields: expect.arrayContaining([
                  { id: 'audio-file', label: 'Audio file', values: [{ value: 'New.ogg' }] },
               ]),
            },
         },
      });
   });

   it.each(['1.5.0', '2.0.0', '3.0.0', '3.1.0'])(
      'uses the selected source order for gameplay indices in %s',
      async (version) => {
         harness = await createWorkerHarness();
         const source = unzipSync(new Uint8Array(archiveFor('Unsorted')));

         for (const start of [1, 8, 16]) {
            const authored = [
               { beat: start + 2, lane: 2 },
               { beat: start, lane: 3 },
               { beat: start, lane: 0 },
               { beat: start + 1, lane: 1 },
            ];
            const chart =
               version.startsWith('1.') || version.startsWith('2.')
                  ? {
                       _version: version,
                       _notes: authored.map(({ beat, lane }) => ({
                          _time: beat,
                          _lineIndex: lane,
                          _lineLayer: 0,
                          _type: 0,
                          _cutDirection: 0,
                       })),
                       _obstacles: [],
                       _events: [],
                    }
                  : {
                       version,
                       colorNotes: authored.map(({ beat, lane }) => ({
                          b: beat,
                          x: lane,
                          y: 0,
                          c: 0,
                          d: 0,
                          a: 0,
                       })),
                    };
            source['Easy.dat'] = strToU8(JSON.stringify(chart));
            const archive = zipSync(source);
            for (const sorting of [false, true]) {
               const loadId = `load-${start}-${sorting}`;
               const request = loadRequest(loadId, loadId, archive.slice().buffer as ArrayBuffer);
               request.options = { ...LOAD_OPTIONS, parse: { ...LOAD_OPTIONS.parse, sorting } };
               harness.dispatch(request);
               const load = await harness.waitFor(
                  (message): message is MapWorkerResponse =>
                     responseFor(loadId)(message) &&
                     (message.type === 'prepared' || message.type === 'error'),
               );
               expect(load.type).toBe('prepared');

               const requestId = `snapshot-${start}-${sorting}`;
               harness.dispatch({
                  type: 'gameplaySnapshot',
                  requestId,
                  loadId,
                  selection: { characteristic: 'Standard', difficulty: 'Easy' },
               });
               const response = await harness.waitFor(responseFor(requestId));
               expect(response.type).toBe('gameplaySnapshot');
               if (response.type !== 'gameplaySnapshot')
                  throw new Error('Snapshot request failed.');
               const expected = sorting
                  ? [authored[2], authored[1], authored[3], authored[0]]
                  : authored;
               expect(
                  response.snapshot.objects.map(({ kind, index, beat, fields }) => ({
                     kind,
                     index,
                     beat,
                     lane: fields.posX,
                  })),
               ).toEqual(expected.map((note, index) => ({ kind: 'note', index, ...note })));
            }
         }
      },
   );

   it('suppresses an older load error after a newer load is prepared', async () => {
      const oldLoad = delayLoad('Old Error', 'old load failed');
      harness = await createWorkerHarness();
      harness.dispatch(
         loadRequest('old-error-request', 'old-error-load', archiveFor('Old Error', [3])),
      );
      harness.dispatch(
         loadRequest('new-error-request', 'new-error-load', archiveFor('New Error', [4])),
      );

      await harness.waitFor(preparedFor('new-error-request'));
      const messageCount = harness.messages.length;
      oldLoad.resolve(undefined);
      await flushMicrotasks();

      expect(
         harness.messages
            .slice(messageCount)
            .filter((entry) => responseFor('old-error-request')(entry.message)),
      ).toEqual([]);
   });

   it('invalidates the prepared map as soon as a new load starts', async () => {
      const pendingLoad = delayLoad('Pending');
      harness = await createWorkerHarness();
      harness.dispatch(loadRequest('first-request', 'first-load', archiveFor('First')));
      await harness.waitFor(preparedFor('first-request'));

      harness.dispatch(loadRequest('pending-request', 'pending-load', archiveFor('Pending')));
      harness.dispatch(informationRequest('pending-information'));
      const informationError = await harness.waitFor(
         (message): message is IMapWorkerError =>
            isMessageOfType<IMapWorkerError>('error')(message) &&
            message.requestId === 'pending-information',
      );
      expect(informationError.error.message).toBe('No prepared map is available for information.');

      pendingLoad.resolve(undefined);
      await harness.waitFor(preparedFor('pending-request'));
   });

   it('reads information from the newest prepared map only', async () => {
      harness = await createWorkerHarness();
      harness.dispatch(
         loadRequest('first-information-load', 'first-information', archiveFor('First')),
      );
      await harness.waitFor(preparedFor('first-information-load'));
      harness.dispatch(
         loadRequest('second-information-load', 'second-information', archiveFor('Second')),
      );
      await harness.waitFor(preparedFor('second-information-load'));

      harness.dispatch(informationRequest('newest-information'));
      const information = await harness.waitFor(responseFor('newest-information'));
      const summary = (
         information as {
            data: {
               summary: { fields: readonly { id: string; values: readonly { value: string }[] }[] };
            };
         }
      ).data.summary;
      const audioField = summary.fields.find((field) => field.id === 'audio-file');
      expect(audioField?.values).toEqual([{ value: 'Second.ogg' }]);
   });

   it('rejects mismatched analysis load IDs and accepts the prepared load ID', async () => {
      const snapshot: IAnalysisSnapshot = {
         loadId: 'analysis-load',
         runId: 'run-matching-analysis',
         scope: 'general',
         general: [],
         difficulties: [],
         failures: [],
      };
      const analysisRequests: IAnalysisRequest[] = [];
      vi.doMock('../../src/checks/analysisService.ts', () => ({
         analyzeChecks: (request: IAnalysisRequest) => {
            analysisRequests.push(request);
            return Promise.resolve(snapshot);
         },
      }));
      vi.doMock('../../src/checks/workerRegistry.ts', () => ({ workerCheckRegistry: {} }));

      harness = await createWorkerHarness();
      harness.dispatch(
         loadRequest('analysis-load-request', 'analysis-load', archiveFor('Analysis')),
      );
      await harness.waitFor(preparedFor('analysis-load-request'));

      harness.dispatch(analysisRequest('mismatched-analysis', 'other-load'));
      const mismatch = await harness.waitFor(
         (message): message is IAnalysisWorkerError =>
            isMessageOfType<IAnalysisWorkerError>('error')(message) &&
            message.requestId === 'mismatched-analysis',
      );
      expect(mismatch.error.message).toBe('Analysis run load ID does not match the prepared map.');

      harness.dispatch(analysisRequest('matching-analysis', 'analysis-load'));
      const complete = await harness.waitFor(
         (message): message is IAnalysisWorkerComplete =>
            isMessageOfType<IAnalysisWorkerComplete>('complete')(message) &&
            message.requestId === 'matching-analysis',
      );
      expect(complete.snapshot).toEqual(snapshot);
      expect(analysisRequests).toHaveLength(1);
      expect(analysisRequests[0]?.contexts[0]?.run.loadId).toBe('analysis-load');
   });

   it('samples loading progress and keeps full progress available to other subscribers', async () => {
      const clock = vi.spyOn(performance, 'now');
      vi.doMock('../../src/checks/analysisService.ts', () => ({
         analyzeChecks: async (request: IAnalysisRequest): Promise<IAnalysisSnapshot> => {
            const run = request.contexts[0].run;
            const times = [0, 1, 32, 33, 34];
            for (const [index, time] of times.entries()) {
               clock.mockReturnValue(time);
               request.onProgress?.({
                  ...run,
                  contextIndex: 0,
                  target: 'general',
                  status: 'completed',
                  completed: index + 1,
                  total: times.length,
                  checkId: 'test',
               });
            }
            return { ...run, general: [], difficulties: [], failures: [] };
         },
      }));
      vi.doMock('../../src/checks/workerRegistry.ts', () => ({ workerCheckRegistry: {} }));

      harness = await createWorkerHarness();
      harness.dispatch(
         loadRequest('progress-load-request', 'progress-load', archiveFor('Progress')),
      );
      await harness.waitFor(preparedFor('progress-load-request'));
      for (const [progressMode, expected] of [
         [undefined, [1, 2, 3, 4, 5]],
         ['sampled', [1, 3, 5]],
         ['none', []],
      ] as const) {
         const requestId = `progress-${progressMode}`;
         harness.dispatch({ ...analysisRequest(requestId, 'progress-load'), progressMode });
         await harness.waitFor(
            (message): message is IAnalysisWorkerComplete =>
               isMessageOfType<IAnalysisWorkerComplete>('complete')(message) &&
               message.requestId === requestId,
         );
         const isProgress = isMessageOfType<IAnalysisWorkerProgress>('progress');
         const actual = harness.messages
            .map(({ message }) => message)
            .filter(
               (message): message is IAnalysisWorkerProgress =>
                  isProgress(message) && message.requestId === requestId,
            )
            .map((message) => message.progress.completed);
         expect(actual).toEqual(expected);
      }
   });

   it('aborts active analysis when a new load starts without stale analysis responses', async () => {
      const analysisStarted = deferred<IAnalysisRequest>();
      const analysisResult = deferred<IAnalysisSnapshot>();
      vi.doMock('../../src/checks/analysisService.ts', () => ({
         analyzeChecks: (request: IAnalysisRequest) => {
            analysisStarted.resolve(request);
            return analysisResult.promise;
         },
      }));
      vi.doMock('../../src/checks/workerRegistry.ts', () => ({ workerCheckRegistry: {} }));

      harness = await createWorkerHarness();
      harness.dispatch(
         loadRequest('analysis-old-load-request', 'analysis-old-load', archiveFor('Analysis Old')),
      );
      await harness.waitFor(preparedFor('analysis-old-load-request'));
      harness.dispatch(analysisRequest('active-analysis', 'analysis-old-load'));
      const analysis = await analysisStarted.promise;

      harness.dispatch(
         loadRequest('analysis-new-load-request', 'analysis-new-load', archiveFor('Analysis New')),
      );
      await harness.waitFor(preparedFor('analysis-new-load-request'));
      expect(analysis.signal.aborted).toBe(true);

      const progress: IAnalysisProgress = {
         loadId: 'analysis-old-load',
         runId: 'run-active-analysis',
         scope: 'general',
         completed: 1,
         total: 1,
         checkId: 'test',
         contextIndex: 0,
         target: 'general',
         status: 'completed',
      };
      analysis.onProgress?.(progress);
      analysisResult.resolve({
         loadId: 'analysis-old-load',
         runId: 'run-active-analysis',
         scope: 'general',
         general: [],
         difficulties: [],
         failures: [],
      });
      await flushMicrotasks();

      expect(
         harness.messages.filter((entry) => responseFor('active-analysis')(entry.message)),
      ).toEqual([]);
   });

   it('suppresses an active analysis error after a newer load starts', async () => {
      const analysisStarted = deferred<IAnalysisRequest>();
      const analysisResult = deferred<IAnalysisSnapshot>();
      vi.doMock('../../src/checks/analysisService.ts', () => ({
         analyzeChecks: (request: IAnalysisRequest) => {
            analysisStarted.resolve(request);
            return analysisResult.promise;
         },
      }));
      vi.doMock('../../src/checks/workerRegistry.ts', () => ({ workerCheckRegistry: {} }));

      harness = await createWorkerHarness();
      harness.dispatch(
         loadRequest('reject-old-load-request', 'reject-old-load', archiveFor('Reject Old')),
      );
      await harness.waitFor(preparedFor('reject-old-load-request'));
      harness.dispatch(analysisRequest('rejected-analysis', 'reject-old-load'));
      const analysis = await analysisStarted.promise;

      harness.dispatch(
         loadRequest('reject-new-load-request', 'reject-new-load', archiveFor('Reject New')),
      );
      await harness.waitFor(preparedFor('reject-new-load-request'));
      expect(analysis.signal.aborted).toBe(true);

      analysisResult.reject(new Error('analysis failed after abort'));
      await flushMicrotasks();

      expect(
         harness.messages.filter((entry) => responseFor('rejected-analysis')(entry.message)),
      ).toEqual([]);
   });
});
