import { describe, expect, it, vi } from 'vitest';
import {
   MapWorkerClient,
   type IAnalysisRequest,
   type IWorkerLike,
} from '../../src/worker/client.ts';
import type { IMapPreparationOptions } from '../../src/beatmap/loading/prepare.ts';
import type {
   AnalysisWorkerRequest,
   IAnalysisWorkerRequest,
} from '../../src/worker/analysisProtocol.ts';
import type { IAnalysisProgress, IAnalysisSnapshot } from '../../src/types/checks/contracts.ts';
import type {
   IMapWorkerLoadRequest,
   IMapWorkerRequest,
   IPreparedMapDto,
   MapWorkerResponse,
} from '../../src/worker/protocol.ts';

type WorkerEventType = 'message' | 'error' | 'messageerror';
type WorkerListener = (event: Event) => void;
type LoadProgress = Extract<MapWorkerResponse, { type: 'progress' }>;

interface PostedMessage {
   readonly message: IMapWorkerRequest | AnalysisWorkerRequest;
   readonly transfer?: readonly Transferable[];
}

class FakeWorker implements IWorkerLike {
   readonly posts: PostedMessage[] = [];
   private readonly listeners: Record<WorkerEventType, Set<WorkerListener>> = {
      message: new Set(),
      error: new Set(),
      messageerror: new Set(),
   };
   terminated = false;

   postMessage(
      message: IMapWorkerRequest | AnalysisWorkerRequest,
      transfer?: Transferable[],
   ): void {
      if (this.terminated) throw new Error('Cannot post to a terminated worker.');
      this.posts.push({ message, transfer });
   }

   terminate(): void {
      this.terminated = true;
   }

   addEventListener(type: WorkerEventType, listener: WorkerListener): void {
      if (this.terminated) return;
      this.listeners[type].add(listener);
   }

   removeEventListener(type: WorkerEventType, listener: WorkerListener): void {
      this.listeners[type].delete(listener);
   }

   emit(type: WorkerEventType, event: Event = new Event(type)): void {
      if (this.terminated) return;
      for (const listener of [...this.listeners[type]]) listener(event);
   }

   emitMessage(data: unknown): void {
      this.emit('message', new MessageEvent('message', { data }));
   }

   listenerCount(type: WorkerEventType): number {
      return this.listeners[type].size;
   }
}

class FakeWorkerFactory {
   readonly workers: FakeWorker[] = [];
   calls = 0;

   readonly create = (): FakeWorker => {
      this.calls++;
      const worker = new FakeWorker();
      this.workers.push(worker);
      return worker;
   };
}

function createClient() {
   const factory = new FakeWorkerFactory();
   return { factory, client: new MapWorkerClient(factory.create) };
}

const LOAD_OPTIONS: IMapPreparationOptions = {
   load: { audio: true, cover: false, contributor: false },
   parse: { sorting: false, dataCheck: false, dataError: true },
};

const PREPARED: IPreparedMapDto = {
   info: {} as IPreparedMapDto['info'],
   beatmaps: [],
   nested: false,
   contributors: [],
   audioInfo: null,
   duration: null,
};

const SNAPSHOT: IAnalysisSnapshot = {
   loadId: 'load-1',
   runId: 'run-1',
   scope: 'general',
   general: [],
   difficulties: [],
   failures: [],
};

function analysisRequest(onProgress?: (progress: IAnalysisProgress) => void): IAnalysisRequest {
   return {
      parameters: { synthetic: { enabled: true } },
      scope: 'general',
      run: { loadId: 'load-1', runId: 'run-1', scope: 'general' },
      audioDuration: null,
      load: {
         nestedZip: false,
         audio: { requested: true, loaded: true, source: 'song.ogg' },
         cover: { requested: false, loaded: false, source: null },
      },
      facts: { date: { day: 1, month: 1 }, aprilFooled: 0 },
      onProgress,
   };
}

function informationRequest(loadId = 'load-1') {
   return { loadId, characteristic: 'Standard', difficulty: 'Expert', rounding: 2, duration: null };
}

function errorEvent(error: Error): Event {
   const event = new Event('error');
   Object.defineProperties(event, {
      error: { value: error },
      message: { value: error.message },
   });
   return event;
}

function postOfType(worker: FakeWorker, type: PostedMessage['message']['type']): PostedMessage {
   const post = worker.posts.find((entry) => entry.message.type === type);
   if (!post) throw new Error(`Expected a ${type} worker message.`);
   return post;
}

function latestAnalysisPost(worker: FakeWorker): PostedMessage {
   const post = [...worker.posts].reverse().find((entry) => entry.message.type === 'analyze');
   if (!post) throw new Error('Expected an analyze worker message.');
   return post;
}

function acknowledgePreload(worker: FakeWorker): void {
   const { requestId } = postOfType(worker, 'preload').message;
   worker.emitMessage({ type: 'preloaded', requestId });
}

function completeLoad(worker: FakeWorker): void {
   const { requestId } = postOfType(worker, 'load').message;
   worker.emitMessage({ type: 'prepared', requestId, data: PREPARED });
}

function loadProgressMessage(requestId: string): LoadProgress {
   return {
      type: 'progress',
      requestId,
      completed: 1,
      total: 2,
      percentage: 50,
      status: 'Parsing',
   };
}

function completeAnalysis(worker: FakeWorker, requestId: string): void {
   worker.emitMessage({ type: 'complete', requestId, snapshot: SNAPSHOT });
}

function expectRequestListenersCleared(worker: FakeWorker, errorListeners = 0): void {
   expect(worker.listenerCount('message')).toBe(0);
   expect(worker.listenerCount('error')).toBe(errorListeners);
   expect(worker.listenerCount('messageerror')).toBe(0);
}

function beginLoad(
   client: MapWorkerClient,
   factory: FakeWorkerFactory,
   callbacks: Parameters<MapWorkerClient['load']>[4] = {},
): {
   readonly archive: ArrayBuffer;
   readonly promise: Promise<IPreparedMapDto>;
   readonly worker: FakeWorker;
} {
   const archive = new ArrayBuffer(8);
   const promise = client.load(
      archive,
      LOAD_OPTIONS,
      new AbortController().signal,
      'load-1',
      callbacks,
   );
   const worker = factory.workers[0];
   if (!worker) throw new Error('Expected the worker factory to create a worker.');
   acknowledgePreload(worker);
   return { archive, promise, worker };
}

async function loadPrepared(
   client: MapWorkerClient,
   factory: FakeWorkerFactory,
): Promise<FakeWorker> {
   const started = beginLoad(client, factory);
   const worker = started.worker;
   completeLoad(worker);
   await expect(started.promise).resolves.toBe(PREPARED);
   return worker;
}

describe('MapWorkerClient transport lifecycle', () => {
   it.each(['error', 'timeout'] as const)(
      'propagates a shared worker %s to pending information and analysis',
      async (failure) => {
         vi.useFakeTimers();
         try {
            const { client, factory } = createClient();
            const worker = await loadPrepared(client, factory);
            const controller = new AbortController();
            const analysis = client.analyze(analysisRequest(), controller.signal);
            const information = client.information(informationRequest(), controller.signal);
            const error = new Error(failure === 'error' ? 'worker crashed' : 'Worker timed out.');
            const results = Promise.allSettled([information, analysis]);

            if (failure === 'error') worker.emit('error', errorEvent(error));
            else await vi.advanceTimersByTimeAsync(120_000);

            const settled = await results;
            for (const result of settled) {
               expect(result.status).toBe('rejected');
               if (result.status !== 'rejected') throw new Error('Expected rejection.');
               expect(result.reason).toMatchObject({ name: 'Error', message: error.message });
            }
            if (settled[0].status === 'rejected' && settled[1].status === 'rejected')
               expect(settled[0].reason).toBe(settled[1].reason);
            expect(worker.terminated).toBe(true);
            expect(vi.getTimerCount()).toBe(0);
            expectRequestListenersCleared(worker);
            controller.abort();
            expect(worker.posts.some((post) => post.message.type === 'cancelAnalysis')).toBe(false);
         } finally {
            vi.useRealTimers();
         }
      },
   );

   it('settles all terminated requests immediately and leaves replacement work untouched', async () => {
      vi.useFakeTimers();
      try {
         const { client, factory } = createClient();
         const controller = new AbortController();
         const load = client.load(new ArrayBuffer(8), LOAD_OPTIONS, controller.signal, 'old');
         const warmup = client.warmup();
         const information = client.information(informationRequest('old'), controller.signal);
         const analysis = client.analyze(analysisRequest(), controller.signal);
         const rejections = [load, warmup, information, analysis].map((promise) =>
            expect(promise).rejects.toMatchObject({ name: 'AbortError' }),
         );
         const oldWorker = factory.workers[0];
         const postCount = oldWorker.posts.length;

         client.terminate();
         client.terminate();
         expect(vi.getTimerCount()).toBe(0);
         expectRequestListenersCleared(oldWorker);

         const replacement = client.load(
            new ArrayBuffer(8),
            LOAD_OPTIONS,
            new AbortController().signal,
            'new',
         );
         const worker = factory.workers[1];
         controller.abort();
         await Promise.all(rejections);
         await vi.advanceTimersByTimeAsync(119_999);
         expect(oldWorker.terminated).toBe(true);
         expect(oldWorker.posts).toHaveLength(postCount);
         expect(worker.terminated).toBe(false);
         acknowledgePreload(worker);
         completeLoad(worker);
         await expect(replacement).resolves.toBe(PREPARED);
         await vi.advanceTimersByTimeAsync(1);
         expect(vi.getTimerCount()).toBe(0);
         expect(worker.terminated).toBe(false);
         await client.warmup();
         expect(worker.posts.filter((post) => post.message.type === 'preload')).toHaveLength(1);
      } finally {
         vi.useRealTimers();
      }
   });

   it('posts the logical load ID and archive, then accepts matching responses only', async () => {
      const { client, factory } = createClient();
      const progress: LoadProgress[] = [];
      const audio: ArrayBuffer[] = [];
      const started = beginLoad(client, factory, {
         onProgress: (value) => progress.push(value),
         onAudio: (value) => audio.push(value),
      });
      const worker = started.worker;
      const load = postOfType(worker, 'load').message as IMapWorkerLoadRequest;
      const archive = started.archive;
      expect(load.loadId).toBe('load-1');
      expect(load.archive).toBe(archive);
      expect(postOfType(worker, 'load').transfer).toEqual([archive]);

      const loadProgress = loadProgressMessage(load.requestId);
      const wrongProgress = { ...loadProgress, requestId: 'other-load' };
      const audioBuffer = new ArrayBuffer(4);
      worker.emitMessage(wrongProgress);
      worker.emitMessage(loadProgress);
      worker.emitMessage({ type: 'audio', requestId: 'other-load', audio: new ArrayBuffer(2) });
      worker.emitMessage({ type: 'audio', requestId: load.requestId, audio: audioBuffer });
      worker.emitMessage({ type: 'prepared', requestId: 'other-load', data: PREPARED });
      completeLoad(worker);

      await expect(started.promise).resolves.toBe(PREPARED);
      expect(progress).toEqual([loadProgress]);
      expect(audio).toEqual([audioBuffer]);
      expectRequestListenersCleared(worker, 1);
      expect(worker.terminated).toBe(false);
   });

   it('rejects an already-aborted load without creating a worker request or posting', async () => {
      const { client, factory } = createClient();
      const controller = new AbortController();
      controller.abort();

      const promise = client.load(new ArrayBuffer(8), LOAD_OPTIONS, controller.signal, 'load-1');

      await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
      expect(factory.calls).toBe(0);
      expect(factory.workers).toHaveLength(0);
   });

   it('posts one transport cancel on analysis abort and ignores late responses', async () => {
      const { client, factory } = createClient();
      const worker = await loadPrepared(client, factory);
      const progress: IAnalysisProgress[] = [];
      const controller = new AbortController();
      const promise = client.analyze(
         analysisRequest((value) => progress.push(value)),
         controller.signal,
      );
      const analyze = latestAnalysisPost(worker).message as IAnalysisWorkerRequest;

      controller.abort();
      await expect(promise).rejects.toMatchObject({ name: 'AbortError' });

      const cancelPosts = worker.posts.filter((entry) => entry.message.type === 'cancelAnalysis');
      expect(cancelPosts).toHaveLength(1);
      expect(cancelPosts[0].message).toEqual({
         type: 'cancelAnalysis',
         requestId: analyze.requestId,
      });
      expectRequestListenersCleared(worker, 1);
      expect(worker.terminated).toBe(false);

      worker.emitMessage({
         type: 'progress',
         requestId: analyze.requestId,
         progress: {
            ...SNAPSHOT,
            completed: 1,
            total: 1,
            checkId: 'late',
            contextIndex: 0,
            target: 'general',
            status: 'completed',
         },
      });
      completeAnalysis(worker, analyze.requestId);
      worker.emitMessage({
         type: 'error',
         requestId: analyze.requestId,
         error: { name: 'LateError', message: 'late error' },
      });
      expect(progress).toEqual([]);
      expect(worker.posts.filter((entry) => entry.message.type === 'cancelAnalysis')).toHaveLength(
         1,
      );
   });

   it('rejects an already-aborted analysis without touching the worker transport', async () => {
      const { client, factory } = createClient();
      const worker = await loadPrepared(client, factory);
      const controller = new AbortController();
      controller.abort();
      const postCount = worker.posts.length;

      const promise = client.analyze(analysisRequest(), controller.signal);

      await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
      expect(factory.calls).toBe(1);
      expect(factory.workers).toEqual([worker]);
      expect(worker.posts).toHaveLength(postCount);
      expect(worker.posts.filter((entry) => entry.message.type === 'cancelAnalysis')).toHaveLength(
         0,
      );
      expectRequestListenersCleared(worker, 1);
   });

   it.each(['error', 'messageerror'] as const)(
      'terminates and cleans up a load worker after %s',
      async (eventType) => {
         const { client, factory } = createClient();
         const started = beginLoad(client, factory);
         const worker = started.worker;

         worker.emit(
            eventType,
            eventType === 'error' ? errorEvent(new Error('worker failed')) : undefined,
         );

         await expect(started.promise).rejects.toThrow(
            eventType === 'error' ? 'worker failed' : 'Worker message could not be decoded.',
         );
         expect(worker.terminated).toBe(true);
         expectRequestListenersCleared(worker);
      },
   );

   it('terminates and detaches an analysis worker after a worker error', async () => {
      const { client, factory } = createClient();
      const worker = await loadPrepared(client, factory);
      const promise = client.analyze(analysisRequest(), new AbortController().signal);

      worker.emit('error', errorEvent(new Error('analysis failed')));

      await expect(promise).rejects.toThrow('analysis failed');
      expect(worker.terminated).toBe(true);
      expectRequestListenersCleared(worker);
      await expect(client.analyze(analysisRequest(), new AbortController().signal)).rejects.toThrow(
         'No loaded map worker is available.',
      );
   });

   it('cleans up an analysis messageerror without terminating the shared worker', async () => {
      const { client, factory } = createClient();
      const worker = await loadPrepared(client, factory);
      const first = client.analyze(analysisRequest(), new AbortController().signal);
      const firstRequest = latestAnalysisPost(worker).message as IAnalysisWorkerRequest;

      worker.emit('messageerror');

      await expect(first).rejects.toThrow('Analysis worker message could not be decoded.');
      expect(worker.terminated).toBe(false);
      expectRequestListenersCleared(worker, 1);

      const second = client.analyze(analysisRequest(), new AbortController().signal);
      const secondRequest = latestAnalysisPost(worker).message as IAnalysisWorkerRequest;
      completeAnalysis(worker, firstRequest.requestId);
      completeAnalysis(worker, secondRequest.requestId);
      await expect(second).resolves.toBe(SNAPSHOT);
      expect(worker.terminated).toBe(false);
   });

   it('restores ordered results from transferred location lists', async () => {
      const { client, factory } = createClient();
      const worker = await loadPrepared(client, factory);
      const initial = analysisRequest();
      const promise = client.analyze(
         { ...initial, scope: 'initial', run: { ...initial.run, scope: 'initial' } },
         new AbortController().signal,
      );
      const request = latestAnalysisPost(worker).message as IAnalysisWorkerRequest;
      expect(request.locationTransport).toBe('float64-v1');

      const locations = Array.from({ length: 64 }, (_, index) => ({
         source: 'colorNote',
         index: index === 0 ? -0 : index,
         beat: index === 1 ? Infinity : index / 3,
         adjustedBeat: index - 0.25,
         seconds: index === 2 ? NaN : index / 5,
      }));
      const result = {
         id: 'probe.timing',
         checkId: 'probe',
         code: 'timing',
         message: [],
         locations,
      };
      const rawResult = {
         ...result,
         id: 'probe.bookmarks',
         locations: locations.map(({ adjustedBeat, seconds, ...row }) => ({
            ...row,
            bookmark: false,
            adjustedBeat,
            seconds,
         })),
      };
      const snapshot: IAnalysisSnapshot = {
         ...SNAPSHOT,
         scope: 'initial',
         general: [result, rawResult],
         difficulties: [
            {
               characteristic: 'Standard',
               difficulty: 'Expert',
               results: [rawResult, { ...result, locations: locations.map((row) => ({ ...row })) }],
            },
         ],
      };
      const packedLocations = [0, 3].map((ordinal) => ({
         ordinal,
         source: 'colorNote',
         rows: new Float64Array(
            locations.flatMap(({ index, beat, adjustedBeat, seconds }) => [
               index,
               beat,
               adjustedBeat,
               seconds,
            ]),
         ),
      }));
      const transfer = packedLocations.map(({ rows }) => rows.buffer);
      const wire = structuredClone(
         {
            type: 'complete',
            requestId: request.requestId,
            snapshot: {
               ...snapshot,
               general: [{ ...result, locations: [] }, rawResult],
               difficulties: [
                  {
                     ...snapshot.difficulties[0],
                     results: [rawResult, { ...result, locations: [] }],
                  },
               ],
            },
            packedLocations,
         },
         { transfer },
      );
      expect(transfer.map((buffer) => buffer.byteLength)).toEqual([0, 0]);

      worker.emitMessage(wire);
      const actual = await promise;
      expect(actual).toStrictEqual(snapshot);
      expect(Object.keys(actual.general[0].locations![0])).toEqual(Object.keys(locations[0]));
      expect(actual.general[0].locations![0]).not.toBe(
         actual.difficulties[0].results[1].locations![0],
      );
      expect(actual.general[1]).toBe(actual.difficulties[0].results[0]);
      expect(Object.isFrozen(actual.general[0].locations![0])).toBe(false);
   });

   it('rejects a malformed packed analysis reply and keeps the worker available', async () => {
      const { client, factory } = createClient();
      const worker = await loadPrepared(client, factory);
      const errorListeners = worker.listenerCount('error');
      const first = client.analyze(analysisRequest(), new AbortController().signal);
      const request = latestAnalysisPost(worker).message as IAnalysisWorkerRequest;
      worker.emitMessage({
         type: 'complete',
         requestId: request.requestId,
         snapshot: {
            ...SNAPSHOT,
            general: [
               { id: 'probe.result', checkId: 'probe', code: 'probe', message: [], locations: [] },
            ],
         },
         packedLocations: [{ ordinal: 0, source: 'colorNote', rows: new Float64Array(5) }],
      });

      await expect(first).rejects.toThrow('Invalid packed analysis locations.');
      expect(worker.terminated).toBe(false);
      expectRequestListenersCleared(worker, errorListeners);

      const second = client.analyze(analysisRequest(), new AbortController().signal);
      const next = latestAnalysisPost(worker).message as IAnalysisWorkerRequest;
      completeAnalysis(worker, next.requestId);
      await expect(second).resolves.toBe(SNAPSHOT);
   });

   it('keeps the loaded worker alive for a matching analysis request', async () => {
      const { client, factory } = createClient();
      const worker = await loadPrepared(client, factory);
      expect(worker.terminated).toBe(false);
      expect(factory.calls).toBe(1);
      expect(factory.workers).toEqual([worker]);

      const progress: IAnalysisProgress[] = [];
      const promise = client.analyze(
         analysisRequest((value) => progress.push(value)),
         new AbortController().signal,
      );
      const analyze = postOfType(worker, 'analyze').message as IAnalysisWorkerRequest;
      expect(analyze.run.loadId).toBe('load-1');
      const matchingProgress: IAnalysisProgress = {
         loadId: 'load-1',
         runId: 'run-1',
         scope: 'general',
         completed: 1,
         total: 1,
         checkId: 'synthetic',
         contextIndex: 0,
         target: 'general',
         status: 'completed',
      };
      worker.emitMessage({
         type: 'progress',
         requestId: analyze.requestId,
         progress: matchingProgress,
      });
      completeAnalysis(worker, analyze.requestId);

      await expect(promise).resolves.toBe(SNAPSHOT);
      expect(progress).toEqual([matchingProgress]);
      expect(worker.terminated).toBe(false);
      expect(factory.calls).toBe(1);
      expect(factory.workers[0]).toBe(worker);
      expectRequestListenersCleared(worker, 1);
   });

   it('terminates a load worker when its absolute deadline expires', async () => {
      vi.useFakeTimers();
      try {
         const { client, factory } = createClient();
         const started = beginLoad(client, factory);
         const rejection = expect(started.promise).rejects.toThrow('Worker timed out.');

         await vi.advanceTimersByTimeAsync(120_000);

         await rejection;
         expect(started.worker.terminated).toBe(true);
         expectRequestListenersCleared(started.worker);
      } finally {
         vi.useRealTimers();
      }
   });

   it('terminates and invalidates an analysis worker when its absolute deadline expires', async () => {
      vi.useFakeTimers();
      try {
         const { client, factory } = createClient();
         const worker = await loadPrepared(client, factory);
         const onLoss = vi.fn();
         client.subscribeToWorkerLoss(onLoss);
         const promise = client.analyze(analysisRequest(), new AbortController().signal);
         const rejection = expect(promise).rejects.toThrow('Worker timed out.');

         await vi.advanceTimersByTimeAsync(120_000);

         await rejection;
         expect(worker.terminated).toBe(true);
         expect(onLoss).toHaveBeenCalledExactlyOnceWith('load-1', expect.any(Error));
         await expect(
            client.analyze(analysisRequest(), new AbortController().signal),
         ).rejects.toThrow('No loaded map worker is available.');
      } finally {
         vi.useRealTimers();
      }
   });

   it('reports an idle worker failure for its associated load', async () => {
      const { client, factory } = createClient();
      const onLoss = vi.fn();
      client.subscribeToWorkerLoss(onLoss);
      const worker = await loadPrepared(client, factory);
      const error = new Error('Map worker stopped.');

      worker.emit('error', errorEvent(error));

      expect(onLoss).toHaveBeenCalledExactlyOnceWith('load-1', error);
      expect(worker.terminated).toBe(true);
      expect(worker.listenerCount('error')).toBe(0);
      client.terminate();
      expect(onLoss).toHaveBeenCalledTimes(1);
   });

   it('times out Information and warmup requests without disposing the loaded worker', async () => {
      vi.useFakeTimers();
      try {
         const { client, factory } = createClient();
         const warmup = client.warmup();
         const load = client.load(
            new ArrayBuffer(8),
            LOAD_OPTIONS,
            new AbortController().signal,
            'load-1',
         );
         const worker = factory.workers[0];
         completeLoad(worker);
         await load;
         const information = client.information(informationRequest(), new AbortController().signal);
         const warmupError = expect(warmup).rejects.toThrow('Worker timed out.');
         const informationError = expect(information).rejects.toThrow('Worker timed out.');

         await vi.advanceTimersByTimeAsync(120_000);
         await Promise.all([warmupError, informationError]);

         expect(worker.terminated).toBe(false);
         expect(worker.listenerCount('message')).toBe(0);
         expect(worker.listenerCount('messageerror')).toBe(0);
      } finally {
         vi.useRealTimers();
      }
   });

   it('clears load deadlines after success and abort', async () => {
      vi.useFakeTimers();
      try {
         const { client, factory } = createClient();
         const started = beginLoad(client, factory);
         completeLoad(started.worker);

         await expect(started.promise).resolves.toBe(PREPARED);
         expect(vi.getTimerCount()).toBe(0);

         const controller = new AbortController();
         const aborted = client.load(new ArrayBuffer(8), LOAD_OPTIONS, controller.signal, 'load-2');
         controller.abort();

         await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
         expect(vi.getTimerCount()).toBe(0);
      } finally {
         vi.useRealTimers();
      }
   });

   it('does not extend a load deadline when progress arrives', async () => {
      vi.useFakeTimers();
      try {
         const { client, factory } = createClient();
         const started = beginLoad(client, factory);
         const load = postOfType(started.worker, 'load').message as IMapWorkerLoadRequest;
         const rejection = expect(started.promise).rejects.toThrow('Worker timed out.');

         await vi.advanceTimersByTimeAsync(60_000);
         started.worker.emitMessage(loadProgressMessage(load.requestId));
         await vi.advanceTimersByTimeAsync(60_000);

         await rejection;
         expect(started.worker.terminated).toBe(true);
      } finally {
         vi.useRealTimers();
      }
   });
});
