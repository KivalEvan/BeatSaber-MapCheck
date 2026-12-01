// @vitest-environment jsdom

import { File as LocalFile } from 'node:buffer';
import { createBeatmap, createInfo, createInfoBeatmap } from 'bsmap';
import {
   serializeDifficulty as serializeV2Difficulty,
   serializeInfo as serializeV2Info,
} from 'bsmap/schema/v2';
import { serializeDifficulty as serializeV3Difficulty } from 'bsmap/schema/v3';
import {
   serializeDifficulty as serializeV4Difficulty,
   serializeInfo as serializeV4Info,
   serializeLightshow as serializeV4Lightshow,
} from 'bsmap/schema/v4';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IAnalysisRequest } from '../../src/checks/analysisService';
import { insufficientLightDefinition } from '../../src/checks/events/insufficientLight.definition';
import { readAnalysisSnapshot } from '../../src/worker/packedLocations';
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
import { resolveMapSource } from '../../src/core/load/sourceResolver.ts';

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

function jsonBytes(value: unknown) {
   return strToU8(JSON.stringify(value));
}

function zipFiles(files: Parameters<typeof zipSync>[0]): ArrayBuffer {
   return zipSync(files).slice().buffer as ArrayBuffer;
}

function archiveFiles(
   title: string,
   audio: readonly number[] = [1, 2, 3],
): Record<string, Uint8Array> {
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
   return {
      'Info.dat': jsonBytes(info),
      'Easy.dat': jsonBytes(difficulty),
      [`${title}.ogg`]: new Uint8Array(audio),
   };
}

function archiveFor(title: string, audio?: readonly number[]): ArrayBuffer {
   return zipFiles(archiveFiles(title, audio));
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

function informationRequest(
   requestId: string,
   loadId: string,
   duration: number | null = null,
): IMapWorkerRequest {
   return {
      type: 'information',
      requestId,
      loadId,
      characteristic: 'Standard',
      difficulty: 'Easy',
      rounding: 2,
      duration,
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

function mockAnalysis(analyzeChecks: (request: IAnalysisRequest) => Promise<IAnalysisSnapshot>) {
   vi.doMock('../../src/checks/analysisService.ts', () => ({ analyzeChecks }));
   vi.doMock('../../src/checks/workerRegistry.ts', () => ({
      workerCheckRegistry: { checks: [], byId: new Map() },
   }));
}

function deferAnalysis() {
   const analysisStarted = deferred<IAnalysisRequest>();
   const analysisResult = deferred<IAnalysisSnapshot>();
   mockAnalysis((request: IAnalysisRequest) => {
      analysisStarted.resolve(request);
      return analysisResult.promise;
   });
   return { analysisStarted, analysisResult };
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

function messageFor<T extends { type: string; requestId: string }>(
   type: T['type'],
   requestId: string,
) {
   const matchesType = isMessageOfType<T>(type);
   return (message: unknown): message is T =>
      matchesType(message) && message.requestId === requestId;
}

const preparedFor = (requestId: string) => messageFor<IMapWorkerPrepared>('prepared', requestId);

const responseFor =
   (requestId: string) =>
   (message: unknown): message is MapWorkerResponse =>
      typeof message === 'object' &&
      message !== null &&
      'requestId' in message &&
      message.requestId === requestId;

function audioTiming(seconds: number): Uint8Array {
   return jsonBytes({
      songFrequency: 44100,
      songSampleCount: seconds * 44100,
      bpmData: [{ sb: 0, eb: 2, si: 0, ei: 44100 }],
   });
}

function chartArchive(
   version: 2 | 3 | 4,
   environment: 'DefaultEnvironment' | 'WeaveEnvironment',
   chart: ReturnType<typeof createBeatmap>,
): ArrayBuffer {
   const info = createInfo({
      song: { title: 'Stats history' },
      audio: { bpm: 120, filename: 'Song.ogg', audioDataFilename: 'AudioData.dat' },
      environmentNames: [environment],
      difficulties: [
         createInfoBeatmap({
            difficulty: 'Easy',
            characteristic: 'Standard',
            environmentId: 0,
            njs: 10,
            filename: 'Easy.dat',
            lightshowFilename: 'Lightshow.dat',
         }),
      ],
   });

   const files: Record<string, Uint8Array> = {
      'Info.dat': jsonBytes(version === 4 ? serializeV4Info(info) : serializeV2Info(info)),
      'Easy.dat': jsonBytes(
         version === 4
            ? serializeV4Difficulty(chart)
            : version === 3
              ? serializeV3Difficulty(chart)
              : serializeV2Difficulty(chart),
      ),
      'Song.ogg': Uint8Array.of(1),
   };
   if (version === 4) {
      files['Lightshow.dat'] = jsonBytes(serializeV4Lightshow(chart));
      files['AudioData.dat'] = audioTiming(10);
   }
   return zipFiles(files);
}

function loadPreparedMap(harness: WorkerHarness, request: IMapWorkerLoadRequest) {
   harness.dispatch(request);
   return harness.waitFor(preparedFor(request.requestId));
}

function loadResponse(harness: WorkerHarness, request: IMapWorkerLoadRequest) {
   harness.dispatch(request);
   return harness.waitFor(
      (message): message is IMapWorkerPrepared | IMapWorkerError =>
         responseFor(request.requestId)(message) &&
         (message.type === 'prepared' || message.type === 'error'),
   );
}

async function preparedChart(harness: WorkerHarness, id: string, archive: ArrayBuffer) {
   const response = await loadResponse(harness, loadRequest(id, id, archive));
   if (response.type === 'error') throw new Error(response.error.message);
   expect(response.data.beatmaps).toHaveLength(1);
   return response.data.beatmaps[0];
}

describe('map worker lifecycle', () => {
   let harness: WorkerHarness | undefined;

   afterEach(() => {
      harness?.cleanup();
      harness = undefined;
      vi.doUnmock('../../src/beatmap/loading/index.ts');
      vi.doUnmock('../../src/checks/analysisService.ts');
      vi.doUnmock('../../src/checks/workerRegistry.ts');
      vi.doUnmock('../../src/app/features/stats/statsModel.ts');
      vi.resetModules();
      vi.restoreAllMocks();
   });

   it.each(['unsupported version', 'invalid JSON'])(
      'stops on an unreadable chart with %s',
      async (problem) => {
         const chart = createBeatmap({
            version: 4,
            difficulty: { colorNotes: [{ time: 1, posX: 1, posY: 1 }] },
         });
         const files = unzipSync(new Uint8Array(chartArchive(4, 'DefaultEnvironment', chart)));
         const difficulty = JSON.parse(strFromU8(files['Easy.dat']));
         if (problem === 'unsupported version') difficulty.version = '9.0.0';
         files['Easy.dat'] = strToU8(problem === 'invalid JSON' ? '{' : JSON.stringify(difficulty));

         harness = await createWorkerHarness();
         const archive = () => zipFiles(files);
         const strict = loadRequest('strict', 'strict-load', archive());
         strict.options = { ...LOAD_OPTIONS, parse: { ...LOAD_OPTIONS.parse, dataCheck: true } };
         harness.dispatch(strict);
         const error = await harness.waitFor(
            (message): message is IMapWorkerError =>
               responseFor('strict')(message) && message.type === 'error',
         );
         expect(error.error.code).toBeUndefined();
      },
   );

   it.each([
      [2, '_notes[0]._lineIndex'],
      [3, 'colorNotes[0].x'],
      [4, 'colorNotesData[0].x'],
   ] as const)(
      'reports a v%i chart schema error in General while still loading it',
      async (version, field) => {
         harness = await createWorkerHarness();
         const chart = createBeatmap({
            version,
            difficulty: { colorNotes: [{ time: 2, posX: 0.5, posY: 1, color: 0, direction: 1 }] },
         });
         for (const dataCheck of [true, false]) {
            const id = `schema-${dataCheck}`;
            const request = loadRequest(id, id, chartArchive(version, 'DefaultEnvironment', chart));
            request.options = { ...LOAD_OPTIONS, parse: { ...LOAD_OPTIONS.parse, dataCheck } };
            const loaded = await loadResponse(harness, request);
            if (loaded.type === 'error') throw new Error(loaded.error.message);
            expect(loaded.data.beatmaps.map(({ info }) => info.filename)).toEqual(['Easy.dat']);

            const requestId = `check-${id}`;
            harness.dispatch({
               ...analysisRequest(requestId, id),
               parameters: { mapSchema: { enabled: true } },
            });
            const result = await harness.waitFor(
               (message): message is IAnalysisWorkerComplete | IAnalysisWorkerError =>
                  (isMessageOfType<IAnalysisWorkerComplete>('complete')(message) ||
                     isMessageOfType<IAnalysisWorkerError>('error')(message)) &&
                  message.requestId === requestId,
            );
            if (result.type === 'error') throw new Error(result.error.message);
            expect(result.snapshot.general).toEqual(
               dataCheck
                  ? [
                       expect.objectContaining({
                          checkId: 'mapSchema',
                          severity: 'error',
                          message: [
                             { type: 'text', text: 'Easy.dat' },
                             { type: 'text', text: expect.stringContaining(field) },
                          ],
                       }),
                    ]
                  : [],
            );
         }
      },
   );

   it('transfers timed check locations from the prepared worker', async () => {
      harness = await createWorkerHarness();
      const worker = harness;
      const loadId = 'packed-locations';
      const chart = createBeatmap({
         version: 3,
         difficulty: {
            colorNotes: Array.from({ length: 64 }, (_, index) => ({
               time: 1 + Math.floor(index / 2),
               posX: 1,
               posY: 1,
               color: 0,
               direction: 1,
            })),
         },
      });
      await preparedChart(worker, loadId, chartArchive(3, 'DefaultEnvironment', chart));

      async function analyze(
         requestId: string,
         locationTransport?: IAnalysisWorkerRequest['locationTransport'],
      ) {
         worker.dispatch({
            ...analysisRequest(requestId, loadId),
            scope: 'selected',
            run: { loadId, runId: 'packed-run', scope: 'selected' },
            selection: { characteristic: 'Standard', difficulty: 'Easy' },
            parameters: { stackedNote: { enabled: true } },
            locationTransport,
         });
         const reply = await worker.waitFor(
            (message): message is IAnalysisWorkerComplete | IAnalysisWorkerError =>
               (isMessageOfType<IAnalysisWorkerComplete>('complete')(message) ||
                  isMessageOfType<IAnalysisWorkerError>('error')(message)) &&
               message.requestId === requestId,
         );
         if (reply.type === 'error') throw new Error(reply.error.message);
         return reply;
      }

      const raw = await analyze('raw');
      const packed = await analyze('packed', 'float64-v1');
      expect(raw.packedLocations).toBeUndefined();
      expect(raw.snapshot.difficulties[0].results[0].locations).toHaveLength(32);
      expect(packed.packedLocations).toHaveLength(1);
      const [list] = packed.packedLocations!;
      expect(list.rows).toHaveLength(32 * 4);
      expect(worker.messages.find(({ message }) => message === packed)?.transfer).toEqual([
         list.rows.buffer,
      ]);
      expect(readAnalysisSnapshot(packed)).toStrictEqual(raw.snapshot);
   });

   it.each([10, 11])('feeds %i embedded or split light events to the same check', async (count) => {
      harness = await createWorkerHarness();
      for (const version of [3, 4] as const) {
         const chart = createBeatmap({
            version,
            lightshow: {
               basicEvents: Array.from({ length: count }, (_, index) => ({
                  time: 1 + index / 4,
                  type: 0,
                  value: 1,
                  floatValue: 1,
               })),
               colorBoostEvents: [
                  { time: 2, toggle: true },
                  { time: 3, toggle: false },
               ],
            },
         });
         const id = 'lighting-history-' + version;
         const map = await preparedChart(
            harness,
            id,
            chartArchive(version, 'DefaultEnvironment', chart),
         );
         expect(map.stats.basicEvents[0]?.total).toBe(count);
         expect(map.stats.basicEvents[5]?.total).toBe(2);
         const checkId = 'check-' + id;
         harness.dispatch({
            ...analysisRequest(checkId, id),
            scope: 'selected',
            run: { loadId: id, runId: 'run-' + id, scope: 'selected' },
            selection: { characteristic: 'Standard', difficulty: 'Easy' },
            parameters: { insufficientLight: insufficientLightDefinition.defaults },
         });
         const result = await harness.waitFor(
            (message): message is IAnalysisWorkerComplete | IAnalysisWorkerError =>
               (isMessageOfType<IAnalysisWorkerComplete>('complete')(message) ||
                  isMessageOfType<IAnalysisWorkerError>('error')(message)) &&
               message.requestId === checkId,
         );
         if (result.type === 'error') throw new Error(result.error.message);
         expect(result.snapshot.failures).toEqual([]);
         expect(
            result.snapshot.difficulties.map(({ results }) => results.map(({ code }) => code)),
         ).toEqual([count === 10 ? ['insufficient-light'] : []]);
      }
   });

   it.each([2, 3] as const)(
      'keeps the v%i legacy difficulty when mixed v4 timing fails in lenient mode',
      async (legacyVersion) => {
         harness = await createWorkerHarness();
         const info = createInfo({
            song: { title: 'Mixed timing history' },
            audio: { bpm: 120, filename: 'Song.ogg', audioDataFilename: 'Timing.dat' },
            difficulties: [
               createInfoBeatmap({
                  characteristic: 'Standard',
                  difficulty: 'Expert',
                  filename: 'Modern.dat',
                  lightshowFilename: 'Modern.lightshow.dat',
                  njs: 10,
               }),
               createInfoBeatmap({
                  characteristic: 'Standard',
                  difficulty: 'Easy',
                  filename: 'Legacy.dat',
                  njs: 10,
               }),
            ],
         });
         const legacy = createBeatmap({
            version: legacyVersion,
            difficulty: { colorNotes: [{ time: 2, color: 0, direction: 1 }] },
         });
         const modern = createBeatmap({ version: 4 });

         const baseFiles = {
            'Info.dat': jsonBytes(serializeV4Info(info)),
            'Legacy.dat': jsonBytes(
               legacyVersion === 2 ? serializeV2Difficulty(legacy) : serializeV3Difficulty(legacy),
            ),
            'Modern.dat': jsonBytes(serializeV4Difficulty(modern)),
            'Modern.lightshow.dat': jsonBytes(serializeV4Lightshow(modern)),
         };
         for (const [timing, sidecar] of [
            ['valid', audioTiming(10)],
            ['missing', null],
            ['malformed JSON', strToU8('{')],
            ['invalid shape', jsonBytes({})],
         ] as const) {
            const files = sidecar ? { ...baseFiles, 'Timing.dat': sidecar } : baseFiles;
            for (const dataError of [false, true]) {
               const id = [legacyVersion, timing, dataError].join(' ');
               const request = loadRequest(id, id, zipFiles(files));
               request.options = { ...LOAD_OPTIONS, parse: { ...LOAD_OPTIONS.parse, dataError } };
               const response = await loadResponse(harness, request);
               if (timing !== 'valid' && dataError) {
                  expect(response.type).toBe('error');
                  if (response.type === 'error')
                     expect(response.error.message).toMatch(/BPM audio timing/i);
                  continue;
               }
               if (response.type === 'error') throw new Error(id + ': ' + response.error.message);
               expect(response.data.info.song.title).toBe('Mixed timing history');
               const expected = timing === 'valid' ? ['Expert', 'Easy'] : ['Easy'];
               expect(response.data.info.difficulties.map(({ difficulty }) => difficulty)).toEqual(
                  expected,
               );
               expect(response.data.beatmaps.map(({ info }) => info.difficulty)).toEqual(expected);
               expect(
                  response.data.beatmaps.find(({ info }) => info.difficulty === 'Easy')
                     ?.statsValues['stats__table-nc-red'],
               ).toBe('1');
            }
         }
      },
   );

   it.each([2, 3, 4] as const)(
      'counts boost transitions in the prepared v%i map',
      async (version) => {
         harness = await createWorkerHarness();
         for (const environment of ['DefaultEnvironment', 'WeaveEnvironment'] as const) {
            for (const toggles of [[], [false], [true, true, false, true, false]]) {
               const chart = createBeatmap({
                  version,
                  lightshow: {
                     basicEvents: [{ time: 1, type: 4, value: 1 }],
                     colorBoostEvents: toggles.map((toggle, index) => ({
                        time: 2 + index,
                        toggle,
                     })),
                  },
               });
               const id = `${environment}-${toggles.length}`;
               const map = await preparedChart(
                  harness,
                  id,
                  chartArchive(version, environment, chart),
               );
               expect(map.eventNames[5]).toBe('Boost Colors');
               expect(map.stats.basicEvents[5]).toEqual({
                  total: toggles.length,
                  chroma: 0,
                  chromaOld: 0,
               });
               expect(
                  Object.values(map.stats.basicEvents).reduce((sum, row) => sum + row.total, 0),
               ).toBe(1 + toggles.length);
            }
         }
      },
   );

   it.each([3, 4] as const)('keeps one-type v%i event box groups and totals', async (version) => {
      harness = await createWorkerHarness();
      let selected: IMapWorkerPrepared['data']['beatmaps'][number];
      vi.doMock('../../src/app/features/stats/statsModel.ts', () => ({
         useStatsModel: () => () => ({ current: { beatmap: selected } }),
      }));
      const { render } = await import('solid-js/web');
      const { EventBoxRows } = await import('../../src/app/features/stats/StatsTableRows.tsx');
      const countsFor = (i: number) => [i + 1, (i + 1) * (i + 2), ((i + 1) * (i + 2) ** 2) / 2];
      const types =
         version === 3
            ? (['color', 'rotate', 'translate'] as const)
            : (['color', 'rotate', 'translate', 'fx'] as const);
      for (const startId of [101, 160]) {
         const groups = types.map((_, typeIndex) =>
            Array.from({ length: typeIndex + 1 }, (_, groupIndex) => ({
               id: startId + typeIndex,
               time: groupIndex + 1,
               boxes: Array.from({ length: typeIndex + 2 }, () => ({
                  events: Array.from({ length: groupIndex + 1 }, (_, index) => ({
                     time: index / 4,
                  })),
               })),
            })),
         );
         const chart = createBeatmap({
            version,
            lightshow: {
               lightColorEventBoxGroups: groups[0],
               lightRotationEventBoxGroups: groups[1],
               lightTranslationEventBoxGroups: groups[2],
               fxEventBoxGroups: groups[3] ?? [],
            },
         });
         const map = await preparedChart(
            harness,
            String(startId),
            chartArchive(version, 'DefaultEnvironment', chart),
         );
         expect(Object.keys(map.eventGroupNames)).toEqual(types.map((_, i) => String(startId + i)));
         const categories = [
            map.stats.lightColorEventBoxGroups,
            map.stats.lightRotationEventBoxGroups,
            map.stats.lightTranslationEventBoxGroups,
            map.stats.fxEventBoxGroups,
         ];
         const totals = [0, 0, 0];
         for (const [i, type] of types.entries()) {
            const counts = countsFor(i);
            expect(categories[i][startId + i]).toEqual({
               groups: counts[0],
               boxes: counts[1],
               bases: counts[2],
            });
            ['group', 'box', 'base'].forEach((kind, j) => {
               expect(map.statsValues[`stats__table-ebg-${kind}-${type}`]).toBe(String(counts[j]));
               totals[j] += counts[j];
            });
         }
         ['group', 'box', 'base'].forEach((kind, j) => {
            expect(map.statsValues[`stats__table-ebg-${kind}-total`]).toBe(String(totals[j]));
         });
         selected = map;
         const body = document.createElement('tbody');
         const dispose = render(EventBoxRows, body);
         try {
            expect(
               Array.from(
                  body.querySelectorAll('th[scope="rowgroup"]'),
                  (cell) => cell.textContent,
               ),
            ).toEqual(types.map((_, i) => String(startId + i)));
            expect(
               Array.from(body.rows, (row) =>
                  Array.from(row.cells)
                     .slice(-3)
                     .map((cell) => Number(cell.textContent)),
               ),
            ).toEqual(
               types.flatMap((_, i) =>
                  Array.from({ length: 4 }, (_, j) => (j === i ? countsFor(i) : [0, 0, 0])),
               ),
            );
         } finally {
            dispose();
         }
      }
   });

   it.each([2, 3, 4] as const)(
      'counts v%i basic-light Chroma fields using their source format',
      async (version) => {
         harness = await createWorkerHarness();
         for (const count of [1, 3, 5]) {
            const legacy = version === 2;
            const color = [0.25, 0.5, 0.75];
            const chart = createBeatmap({
               version,
               lightshow: {
                  basicEvents: [
                     ...Array.from({ length: count }, (_, i) => ({
                        time: i + 1,
                        type: 4,
                        value: 1,
                        customData: legacy ? { _color: color } : { color },
                     })),
                     { time: count + 1, type: 4, value: 1 },
                  ],
               },
            });
            const map = await preparedChart(
               harness,
               String(count),
               chartArchive(version, 'DefaultEnvironment', chart),
            );
            expect(map.stats.basicEvents[4]).toEqual({
               total: count + 1,
               chroma: count,
               chromaOld: 0,
            });
         }
      },
   );

   it.each([60, 240])('uses active v3 tempo %i in mapped NPS', async (bpm) => {
      harness = await createWorkerHarness();
      for (const changeBeat of [2, 6, 10]) {
         const chart = createBeatmap({
            version: 3,
            difficulty: {
               bpmEvents: [{ time: changeBeat, bpm }],
               colorNotes: [0, changeBeat, changeBeat + 8].map((time) => ({ time })),
            },
         });
         const map = await preparedChart(
            harness,
            String(changeBeat),
            chartArchive(3, 'DefaultEnvironment', chart),
         );
         const elapsed = changeBeat / 2 + (8 * 60) / bpm;
         expect(map.statsValues['stats__table-nps-mapped']).toBe(
            String(Math.round((3 / elapsed) * 100) / 100),
         );
      }
   });

   it.each([
      { dataCheck: true, dataError: true },
      { dataCheck: true, dataError: false },
      { dataCheck: false, dataError: true },
   ])(
      'uses the v3 BPM beat default with dataCheck=$dataCheck and dataError=$dataError',
      async (validation) => {
         const chart = createBeatmap({
            version: 3,
            difficulty: { colorNotes: [{ time: 0 }, { time: 12 }] },
         });
         const files = unzipSync(new Uint8Array(chartArchive(3, 'DefaultEnvironment', chart)));
         files['Easy.dat'] = jsonBytes({
            ...serializeV3Difficulty(chart),
            bpmEvents: [{ b: 8, m: 0 }, { m: 60 }, { b: 4, m: 240 }],
         });

         harness = await createWorkerHarness();
         const request = loadRequest('bpm-default', 'bpm-default', zipFiles(files));
         request.options = { ...LOAD_OPTIONS, parse: { ...LOAD_OPTIONS.parse, ...validation } };
         const response = await loadResponse(harness, request);
         if (response.type === 'error') throw new Error(response.error.message);
         expect(response.data.beatmaps).toHaveLength(1);
         // Four beats each at 60, 240 and the base 120 BPM take seven seconds.
         expect(response.data.beatmaps[0].statsValues['stats__table-nps-mapped']).toBe('0.29');
      },
   );

   it.each([2, 3] as const)(
      'projects Play Time endpoints in v%i including beat zero',
      async (version) => {
         harness = await createWorkerHarness();
         const cases = [
            { beats: [0], start: '0:00', end: '0:00', length: '0:00' },
            { beats: [], start: null, end: null, length: null },
            ...[2, 7, 11].flatMap((seconds) => {
               const time = `0:${String(seconds).padStart(2, '0')}`;
               return [
                  { beats: [0, 2 * seconds], start: '0:00', end: time, length: time },
                  { beats: [2 * seconds], start: time, end: time, length: '0:00' },
               ];
            }),
         ];
         for (const [index, { beats, start, end, length }] of cases.entries()) {
            const id = String(index);
            const chart = createBeatmap({
               version,
               difficulty: { colorNotes: beats.map((time) => ({ time })) },
            });
            await preparedChart(harness, id, chartArchive(version, 'DefaultEnvironment', chart));
            for (const duration of [20, null]) {
               const requestId = `information-${id}-${duration}`;
               harness.dispatch(informationRequest(requestId, id, duration));
               const response = await harness.waitFor(
                  (message): message is MapWorkerResponse =>
                     responseFor(requestId)(message) &&
                     (message.type === 'information' || message.type === 'error'),
               );
               if (response.type === 'error') throw new Error(response.error.message);
               if (response.type !== 'information') throw new Error('Expected Information rows.');
               const values = response.data.rows.find(
                  (row) => row.id === 'info__play-time',
               )?.values;
               expect(values, JSON.stringify({ beats, duration })).toEqual([
                  start === null
                     ? 'N/A'
                     : `${start} to ${end}${duration ? ` -- [ ${length} / 0:20 ]` : ''}`,
               ]);
            }
         }
      },
   );

   it('keeps single-load progress, audio, and prepared behavior', async () => {
      harness = await createWorkerHarness();
      const prepared = await loadPreparedMap(
         harness,
         loadRequest('load-request', 'load-1', archiveFor('Single', [7, 8, 9])),
      );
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
         const source = archiveFiles('Nested', [7, 8, 9]);
         for (const [filename, seconds] of [
            ['Info.dat', 3],
            ['info.dat', 4],
            ['Info.json', 5],
            ['info.json', 6],
         ] as const) {
            const timing = (duration: number) =>
               jsonBytes({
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
               });
            const correct = {
               [folder + filename]: source['Info.dat'],
               [folder + 'Easy.dat']: source['Easy.dat'],
               [folder + 'Nested.ogg']: source['Nested.ogg'],
               [folder + 'BPMInfo.dat']: timing(seconds),
            };
            const decoys = {
               'LookalikeInfo.dat': source['Info.dat'],
               'Summer/Deep/Info.dat': source['Info.dat'],
               'Easy.dat': strToU8('{"version":"3.0.0"}'),
               'Nested.ogg': Uint8Array.of(1),
               'BPMInfo.dat': timing(7),
            };
            for (const decoysFirst of [false, true]) {
               const archive = zipFiles(
                  decoysFirst ? { ...decoys, ...correct } : { ...correct, ...decoys },
               );
               const extension = decoysFirst ? 'bsl' : 'zip';
               // jsdom's File does not expose arrayBuffer, so use Node's Web API File.
               const file = new LocalFile([archive], `map.${extension}`) as unknown as File;
               const { archive: uploaded } = await resolveMapSource(
                  { kind: 'file', file },
                  new AbortController().signal,
                  () => {
                     throw new Error('A local file must not report network progress.');
                  },
               );
               const requestId = `${filename}-${extension}`;
               const response = await loadResponse(
                  harness,
                  loadRequest(requestId, requestId, uploaded),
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
         const preferred = archiveFiles('Preferred');
         const other = archiveFiles('Other');
         const entries = (files: Record<string, Uint8Array>, folder: string) =>
            Object.fromEntries(Object.entries(files).map(([path, file]) => [folder + path, file]));
         const preferredFiles = {
            [preferredFolder + 'info.json']: other['Info.dat'],
            ...entries(preferred, preferredFolder),
         };
         const otherFiles = entries(other, 'Other/');
         for (const otherFirst of [false, true]) {
            const archive = zipFiles(
               otherFirst
                  ? { ...otherFiles, ...preferredFiles }
                  : { ...preferredFiles, ...otherFiles },
            );
            const requestId = String(otherFirst);
            const response = await loadResponse(
               harness,
               loadRequest(requestId, requestId, archive),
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
            jsonBytes({
               version: '4.0.0',
               basicEvents: Array.from({ length: count }, (_, index) => ({ b: 2 + index, i: 0 })),
               basicEventsData: [{ t: 0, i: 1, f: 1 }],
            });
         const correct = {
            [folder + 'Info.dat']: jsonBytes(info),
            [folder + 'Easy.dat']: jsonBytes({
               version: '4.0.0',
               colorNotes: [{ b: 2, i: 0 }],
               colorNotesData: [{ c: 0, x: 0, y: 0, d: 1 }],
            }),
            [folder + 'song.ogg']: Uint8Array.of(1),
            [folder + lightshowDataFilename]: lightshow(eventCount),
            [folder + audioDataFilename]: audioTiming(8),
         };
         const decoys = {
            [lightshowDataFilename]: lightshow(1),
            [audioDataFilename]: audioTiming(10),
         };
         for (const decoysFirst of [false, true]) {
            const archive = zipFiles(
               decoysFirst ? { ...decoys, ...correct } : { ...correct, ...decoys },
            );
            const requestId = String(decoysFirst);
            const response = await loadResponse(
               harness,
               loadRequest(requestId, requestId, archive),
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
            const source = archiveFiles('Versioned');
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
            const archive = zipFiles({
               [prefix + filename]: jsonBytes(info),
               [prefix + 'Easy.dat']: source['Easy.dat'],
               [prefix + 'Versioned.ogg']: source['Versioned.ogg'],
            });
            const load = await loadResponse(harness, loadRequest(version, version, archive));
            expect(load.type).toBe('prepared');

            const requestId = `info-${version}`;
            harness.dispatch(informationRequest(requestId, version));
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

   it.each([false, true])(
      'keeps first usable selections and original Info after a partial load (alternate first: %s)',
      async (alternateFirst) => {
         const snapshot: IAnalysisSnapshot = {
            loadId: 'partial-load',
            runId: 'run-partial-analysis',
            scope: 'general',
            general: [],
            difficulties: [],
            failures: [],
         };
         const analysisRequests: IAnalysisRequest[] = [];
         mockAnalysis((request: IAnalysisRequest) => {
            analysisRequests.push(request);
            return Promise.resolve(snapshot);
         });
         vi.spyOn(console, 'error').mockImplementation(() => {});
         const files = archiveFiles('Partial');
         const info = JSON.parse(strFromU8(files['Info.dat']));
         const [standard] = info._difficultyBeatmapSets;
         const [easy] = standard._difficultyBeatmaps;
         const alternate = { ...easy, _beatmapFilename: 'Alternate.dat' };
         const usable = alternateFirst ? [alternate, easy] : [easy, alternate];
         standard._difficultyBeatmaps = [
            { ...easy, _beatmapFilename: 'MissingEasy.dat' },
            {
               ...easy,
               _difficulty: 'Normal',
               _difficultyRank: 3,
               _beatmapFilename: 'MissingNormal.dat',
            },
            ...usable,
         ];
         const lawless = {
            _beatmapCharacteristicName: 'Lawless',
            _difficultyBeatmaps: [
               { ...easy, _difficulty: 'Expert', _difficultyRank: 7, _beatmapFilename: 'Lawless.dat' },
               { ...easy, _beatmapFilename: 'Lawless.dat' },
            ],
         };
         info._difficultyBeatmapSets = alternateFirst ? [standard, lawless] : [lawless, standard];
         files['Alternate.dat'] = files['Easy.dat'];
         files['Lawless.dat'] = files['Easy.dat'];
         files['Info.dat'] = jsonBytes(info);
         const archive = zipFiles(files);
         const request = loadRequest('partial-request', 'partial-load', archive);
         request.options = { ...LOAD_OPTIONS, parse: { ...LOAD_OPTIONS.parse, dataError: false } };
         harness = await createWorkerHarness();
         const prepared = await loadPreparedMap(harness, request);
         const keys = (difficulties: typeof prepared.data.info.difficulties) =>
            difficulties.map(({ characteristic, difficulty, filename }) => [
               characteristic,
               difficulty,
               filename,
            ]);
         const expectedStandard = [['Standard', 'Easy', usable[0]._beatmapFilename]];
         const expectedLawless = [
            ['Lawless', 'Expert', 'Lawless.dat'],
            ['Lawless', 'Easy', 'Lawless.dat'],
         ];
         const expected = alternateFirst
            ? [...expectedStandard, ...expectedLawless]
            : [...expectedLawless, ...expectedStandard];
         expect(keys(prepared.data.beatmaps.map(({ info }) => info))).toEqual(expected);
         expect(keys(prepared.data.info.difficulties)).toEqual(expected);

         for (const [requested, selection] of [
            [
               { characteristic: null, difficulty: null },
               { characteristic: 'Standard', difficulty: 'Easy' },
            ],
            [
               { characteristic: 'Standard', difficulty: 'Normal' },
               { characteristic: 'Standard', difficulty: 'Easy' },
            ],
            [
               { characteristic: 'Lawless', difficulty: 'Normal' },
               { characteristic: 'Lawless', difficulty: 'Expert' },
            ],
            [
               { characteristic: 'Lawless', difficulty: 'Easy' },
               { characteristic: 'Lawless', difficulty: 'Easy' },
            ],
         ] as const) {
            expect(fallbackSelection(prepared.data.info, requested)).toEqual(selection);
            expect(
               prepared.data.info.difficulties.filter(
                  ({ characteristic, difficulty }) =>
                     characteristic === selection.characteristic &&
                     difficulty === selection.difficulty,
               ),
            ).toHaveLength(1);
         }

         harness.dispatch(analysisRequest('partial-analysis', 'partial-load'));
         await harness.waitFor(messageFor<IAnalysisWorkerComplete>('complete', 'partial-analysis'));
         expect(analysisRequests).toHaveLength(1);
         const originalStandard = [
            ['Standard', 'Easy', 'MissingEasy.dat'],
            ['Standard', 'Normal', 'MissingNormal.dat'],
            ['Standard', 'Easy', usable[0]._beatmapFilename],
            ['Standard', 'Easy', usable[1]._beatmapFilename],
         ];
         const original = alternateFirst
            ? [...originalStandard, ...expectedLawless]
            : [...expectedLawless, ...originalStandard];
         expect(keys(analysisRequests[0].contexts[0].info.difficulties)).toEqual(original);
      },
   );

   it('suppresses every stale response when an older load finishes after a newer load', async () => {
      const oldLoad = delayLoad('Old');
      harness = await createWorkerHarness();
      harness.dispatch(loadRequest('old-request', 'old-load', archiveFor('Old', [1])));
      await loadPreparedMap(
         harness,
         loadRequest('new-request', 'new-load', archiveFor('New', [2])),
      );
      const messageCount = harness.messages.length;
      oldLoad.resolve(undefined);
      await flushMicrotasks();

      expect(
         harness.messages
            .slice(messageCount)
            .filter((entry) => responseFor('old-request')(entry.message)),
      ).toEqual([]);

      harness.dispatch(informationRequest('information-request', 'new-load'));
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
         const source = archiveFiles('Unsorted');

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
            source['Easy.dat'] = jsonBytes(chart);
            const archive = zipFiles(source);
            for (const sorting of [false, true]) {
               const loadId = `load-${start}-${sorting}`;
               const request = loadRequest(loadId, loadId, archive);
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
      await loadPreparedMap(
         harness,
         loadRequest('new-error-request', 'new-error-load', archiveFor('New Error', [4])),
      );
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
      await loadPreparedMap(
         harness,
         loadRequest('first-request', 'first-load', archiveFor('First')),
      );

      harness.dispatch(loadRequest('pending-request', 'pending-load', archiveFor('Pending')));
      harness.dispatch(informationRequest('pending-information', 'pending-load'));
      const informationError = await harness.waitFor(
         messageFor<IMapWorkerError>('error', 'pending-information'),
      );
      expect(informationError.error.message).toBe('No prepared map is available for information.');

      pendingLoad.resolve(undefined);
      await harness.waitFor(preparedFor('pending-request'));
   });

   it('reads information from the newest prepared map only', async () => {
      harness = await createWorkerHarness();
      await loadPreparedMap(
         harness,
         loadRequest('first-information-load', 'first-information', archiveFor('First')),
      );
      await loadPreparedMap(
         harness,
         loadRequest('second-information-load', 'second-information', archiveFor('Second')),
      );

      harness.dispatch(informationRequest('stale-information', 'first-information'));
      expect(await harness.waitFor(responseFor('stale-information'))).toMatchObject({
         type: 'error',
         error: { message: 'Information load ID does not match the prepared map.' },
      });
      harness.dispatch(informationRequest('newest-information', 'second-information'));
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
      mockAnalysis((request: IAnalysisRequest) => {
         analysisRequests.push(request);
         return Promise.resolve(snapshot);
      });

      harness = await createWorkerHarness();
      await loadPreparedMap(
         harness,
         loadRequest('analysis-load-request', 'analysis-load', archiveFor('Analysis')),
      );

      harness.dispatch(analysisRequest('mismatched-analysis', 'other-load'));
      const mismatch = await harness.waitFor(
         messageFor<IAnalysisWorkerError>('error', 'mismatched-analysis'),
      );
      expect(mismatch.error.message).toBe('Analysis run load ID does not match the prepared map.');

      harness.dispatch(analysisRequest('matching-analysis', 'analysis-load'));
      const complete = await harness.waitFor(
         messageFor<IAnalysisWorkerComplete>('complete', 'matching-analysis'),
      );
      expect(complete.snapshot).toEqual(snapshot);
      expect(analysisRequests).toHaveLength(1);
      expect(analysisRequests[0]?.contexts[0]?.run.loadId).toBe('analysis-load');
   });

   it('samples loading progress and keeps full progress available to other subscribers', async () => {
      const clock = vi.spyOn(performance, 'now');
      mockAnalysis(async (request: IAnalysisRequest): Promise<IAnalysisSnapshot> => {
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
      });

      harness = await createWorkerHarness();
      await loadPreparedMap(
         harness,
         loadRequest('progress-load-request', 'progress-load', archiveFor('Progress')),
      );
      for (const [progressMode, expected] of [
         [undefined, [1, 2, 3, 4, 5]],
         ['sampled', [1, 3, 5]],
         ['none', []],
      ] as const) {
         const requestId = `progress-${progressMode}`;
         harness.dispatch({ ...analysisRequest(requestId, 'progress-load'), progressMode });
         await harness.waitFor(messageFor<IAnalysisWorkerComplete>('complete', requestId));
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
      const { analysisStarted, analysisResult } = deferAnalysis();

      harness = await createWorkerHarness();
      await loadPreparedMap(
         harness,
         loadRequest('analysis-old-load-request', 'analysis-old-load', archiveFor('Analysis Old')),
      );
      harness.dispatch(analysisRequest('active-analysis', 'analysis-old-load'));
      const analysis = await analysisStarted.promise;

      await loadPreparedMap(
         harness,
         loadRequest('analysis-new-load-request', 'analysis-new-load', archiveFor('Analysis New')),
      );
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

   it('keeps a legacy difficulty when v4 audio timing is unusable and ignores Info filename suffix decoys', async () => {
      const files = archiveFiles('Nested');
      const info = JSON.parse(strFromU8(files['Info.dat']));
      const difficulties = info._difficultyBeatmapSets[0]._difficultyBeatmaps;
      difficulties.push({
         ...difficulties[0],
         _difficulty: 'Expert',
         _difficultyRank: 7,
         _beatmapFilename: 'Modern.dat',
      });
      const bytes = zipFiles({
         'NotInfo.dat': strToU8('{}'),
         'Map/Info.dat': jsonBytes(info),
         'Map/Easy.dat': files['Easy.dat'],
         'Map/Modern.dat': jsonBytes({ version: '4.0.0' }),
         'Map/BPMInfo.dat': jsonBytes({
            _songFrequency: 0,
            _songSampleCount: 44100,
            _regions: [
               { _startBeat: 0, _endBeat: 2, _startSampleIndex: 0, _endSampleIndex: 44100 },
            ],
         }),
      });
      const request = loadRequest('timing-request', 'timing-load', bytes);
      request.options = { ...LOAD_OPTIONS, parse: { ...LOAD_OPTIONS.parse, dataError: false } };
      harness = await createWorkerHarness();
      const prepared = await loadPreparedMap(harness, request);
      expect(prepared.data.nested).toBe(true);
      expect(prepared.data.info.song.title).toBe('Nested');
      expect(prepared.data.beatmaps.map((beatmap) => beatmap.info.difficulty)).toEqual(['Easy']);
      expect(prepared.data.warnings).toEqual(
         expect.arrayContaining([
            expect.stringContaining('positive sample rate'),
            expect.stringContaining('Skipped Standard Expert'),
         ]),
      );
   });

   it('fails before publishing a prepared map with no usable difficulties', async () => {
      const files = archiveFiles('No Difficulties');
      delete files['Easy.dat'];
      const request = loadRequest('no-difficulties', 'empty', zipFiles(files));
      request.options = { ...LOAD_OPTIONS, parse: { ...LOAD_OPTIONS.parse, dataError: false } };
      harness = await createWorkerHarness();
      harness.dispatch(request);
      const failed = await harness.waitFor(messageFor<IMapWorkerError>('error', 'no-difficulties'));
      expect(failed.error.message).toContain('No usable difficulties. Missing Easy.dat');
   });

   it('publishes the first usable chart for a repeated difficulty selection', async () => {
      const files = archiveFiles('Duplicate');
      const info = JSON.parse(strFromU8(files['Info.dat']));
      const difficulties = info._difficultyBeatmapSets[0]._difficultyBeatmaps;
      difficulties.unshift({ ...difficulties[0], _beatmapFilename: 'Missing.dat' });
      difficulties.push({ ...difficulties[1], _beatmapFilename: 'Alternate.dat' });
      files['Info.dat'] = jsonBytes(info);
      files['Alternate.dat'] = files['Easy.dat'];
      harness = await createWorkerHarness();
      const prepared = await loadPreparedMap(
         harness,
         loadRequest('duplicates', 'duplicates-load', zipFiles(files)),
      );
      expect(prepared.data.beatmaps.map(({ info }) => info.filename)).toEqual(['Easy.dat']);
      expect(prepared.data.warnings).toContain(
         'Ignored duplicate difficulties after the first usable entry: Standard Easy.',
      );
   });

   it('suppresses an active analysis error after a newer load starts', async () => {
      const { analysisStarted, analysisResult } = deferAnalysis();

      harness = await createWorkerHarness();
      await loadPreparedMap(
         harness,
         loadRequest('reject-old-load-request', 'reject-old-load', archiveFor('Reject Old')),
      );
      harness.dispatch(analysisRequest('rejected-analysis', 'reject-old-load'));
      const analysis = await analysisStarted.promise;

      await loadPreparedMap(
         harness,
         loadRequest('reject-new-load-request', 'reject-new-load', archiveFor('Reject New')),
      );
      expect(analysis.signal.aborted).toBe(true);

      analysisResult.reject(new Error('analysis failed after abort'));
      await flushMicrotasks();

      expect(
         harness.messages.filter((entry) => responseFor('rejected-analysis')(entry.message)),
      ).toEqual([]);
   });
});
