import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IAnalysisRequest } from '../../src/checks/analysisService';
import type {
   AnalysisWorkerRequest,
   IAnalysisWorkerComplete,
   IAnalysisWorkerError,
   IAnalysisWorkerRequest,
} from '../../src/worker/analysisProtocol';
import type {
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
