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

function informationRequest(requestId: string, duration: number | null = null): IMapWorkerRequest {
   return {
      type: 'information',
      requestId,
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
   const encode = (value: unknown) => strToU8(JSON.stringify(value));
   const files: Record<string, Uint8Array> = {
      'Info.dat': encode(version === 4 ? serializeV4Info(info) : serializeV2Info(info)),
      'Easy.dat': encode(
         version === 4
            ? serializeV4Difficulty(chart)
            : version === 3
              ? serializeV3Difficulty(chart)
              : serializeV2Difficulty(chart),
      ),
      'Song.ogg': Uint8Array.of(1),
   };
   if (version === 4) {
      files['Lightshow.dat'] = encode(serializeV4Lightshow(chart));
      files['AudioData.dat'] = encode({
         songFrequency: 44100,
         songSampleCount: 441000,
         bpmData: [{ sb: 0, eb: 2, si: 0, ei: 44100 }],
      });
   }
   return zipSync(files).slice().buffer as ArrayBuffer;
}

async function preparedChart(harness: WorkerHarness, id: string, archive: ArrayBuffer) {
   harness.dispatch(loadRequest(id, id, archive));
   const response = await harness.waitFor(
      (message): message is MapWorkerResponse =>
         responseFor(id)(message) && (message.type === 'prepared' || message.type === 'error'),
   );
   if (response.type === 'error') throw new Error(response.error.message);
   if (response.type !== 'prepared') throw new Error('Expected a prepared map.');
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

   it.each(['invalid lane', 'unsupported version', 'invalid JSON'])(
      'classifies the strict load response for %s',
      async (problem) => {
         const chart = createBeatmap({
            version: 4,
            difficulty: { colorNotes: [{ time: 1, posX: 1, posY: 1 }] },
         });
         const files = unzipSync(new Uint8Array(chartArchive(4, 'DefaultEnvironment', chart)));
         const difficulty = JSON.parse(strFromU8(files['Easy.dat']));
         if (problem === 'invalid lane') difficulty.colorNotesData[0].x = 0.5;
         if (problem === 'unsupported version') difficulty.version = '9.0.0';
         files['Easy.dat'] = strToU8(problem === 'invalid JSON' ? '{' : JSON.stringify(difficulty));

         harness = await createWorkerHarness();
         const archive = () => zipSync(files).slice().buffer as ArrayBuffer;
         const strict = loadRequest('strict', 'strict-load', archive());
         strict.options = { ...LOAD_OPTIONS, parse: { ...LOAD_OPTIONS.parse, dataCheck: true } };
         harness.dispatch(strict);
         const error = await harness.waitFor(
            (message): message is IMapWorkerError =>
               responseFor('strict')(message) && message.type === 'error',
         );
         if (problem === 'invalid lane') {
            expect(error.error).toMatchObject({
               code: 'beatmap-schema',
               message: expect.stringContaining('colorNotesData[0].x'),
            });
            const relaxed = loadRequest('relaxed', 'relaxed-load', archive());
            relaxed.options = {
               ...strict.options,
               parse: { ...strict.options.parse, dataError: false },
            };
            harness.dispatch(relaxed);
            expect((await harness.waitFor(preparedFor('relaxed'))).data.beatmaps).toHaveLength(1);
         } else {
            expect(error.error.code).toBeUndefined();
         }
      },
   );

   it.each([2, 3] as const)('loads v%i maps through the worker with Data check off', async (version) => {
      harness = await createWorkerHarness();
      const chart = createBeatmap({
         version,
         difficulty: { colorNotes: [{ time: 2, posX: 0.5, posY: 1, color: 0, direction: 1 }] },
      });
      const archive = () => chartArchive(version, 'DefaultEnvironment', chart);
      const strict = loadRequest('legacy-strict', 'legacy-strict', archive());
      strict.options = { ...LOAD_OPTIONS, parse: { ...LOAD_OPTIONS.parse, dataCheck: true } };
      harness.dispatch(strict);
      const error = await harness.waitFor(
         (message): message is IMapWorkerError =>
            responseFor('legacy-strict')(message) && message.type === 'error',
      );
      expect(error.error).toMatchObject({ code: 'beatmap-schema' });
      const loaded = await preparedChart(harness, 'legacy-relaxed', archive());
      expect(loaded.info.filename).toBe('Easy.dat');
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
         const encode = (value: unknown) => strToU8(JSON.stringify(value));
         const baseFiles = {
            'Info.dat': encode(serializeV4Info(info)),
            'Legacy.dat': encode(
               legacyVersion === 2 ? serializeV2Difficulty(legacy) : serializeV3Difficulty(legacy),
            ),
            'Modern.dat': encode(serializeV4Difficulty(modern)),
            'Modern.lightshow.dat': encode(serializeV4Lightshow(modern)),
         };
         const valid = {
            songFrequency: 44100,
            songSampleCount: 441000,
            bpmData: [{ sb: 0, eb: 2, si: 0, ei: 44100 }],
         };
         for (const [timing, sidecar] of [
            ['valid', encode(valid)],
            ['missing', null],
            ['malformed JSON', strToU8('{')],
            ['invalid shape', encode({})],
         ] as const) {
            const files = sidecar ? { ...baseFiles, 'Timing.dat': sidecar } : baseFiles;
            for (const dataError of [false, true]) {
               const id = [legacyVersion, timing, dataError].join(' ');
               const request = loadRequest(id, id, zipSync(files).slice().buffer as ArrayBuffer);
               request.options = { ...LOAD_OPTIONS, parse: { ...LOAD_OPTIONS.parse, dataError } };
               harness.dispatch(request);
               const response = await harness.waitFor(
                  (message): message is IMapWorkerPrepared | IMapWorkerError =>
                     responseFor(id)(message) &&
                     (message.type === 'prepared' || message.type === 'error'),
               );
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
               harness.dispatch(informationRequest(requestId, duration));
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
            ['info.dat', 4],
            ['Info.json', 5],
            ['info.json', 6],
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
            const decoys = {
               'LookalikeInfo.dat': source['Info.dat'],
               'Summer/Deep/Info.dat': source['Info.dat'],
               'Easy.dat': strToU8('{"version":"3.0.0"}'),
               'Nested.ogg': Uint8Array.of(1),
               'BPMInfo.dat': timing(7),
            };
            for (const decoysFirst of [false, true]) {
               const archive = zipSync(
                  decoysFirst ? { ...decoys, ...correct } : { ...correct, ...decoys },
               );
               const archiveBytes = archive.slice().buffer as ArrayBuffer;
               const extension = decoysFirst ? 'bsl' : 'zip';
               // jsdom's File does not expose arrayBuffer, so use Node's Web API File.
               const file = new LocalFile([archiveBytes], `map.${extension}`) as unknown as File;
               const { archive: uploaded } = await resolveMapSource(
                  { kind: 'file', file },
                  new AbortController().signal,
                  () => {
                     throw new Error('A local file must not report network progress.');
                  },
               );
               const requestId = `${filename}-${extension}`;
               harness.dispatch(loadRequest(requestId, requestId, uploaded));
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
         await harness.waitFor(
            (message): message is IAnalysisWorkerComplete =>
               isMessageOfType<IAnalysisWorkerComplete>('complete')(message) &&
               message.requestId === 'partial-analysis',
         );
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
