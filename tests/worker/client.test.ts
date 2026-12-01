import { describe, expect, it, vi } from 'vitest';
import {
   MapWorkerClient,
   type IAnalysisRequest,
   type IWorkerLike,
} from '../../src/worker/client.ts';
import type { ILoadSettingsSnapshot } from '../../src/core/load/contracts.ts';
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

const LOAD_OPTIONS: ILoadSettingsSnapshot = {
   load: { audio: true, cover: false, contributor: false },
   parse: { sorting: false, dataCheck: false, dataError: true },
   facts: { aprilFooled: 0 },
};

const PREPARED: IPreparedMapDto = {
   info: {} as IPreparedMapDto['info'],
   beatmaps: [],
   nested: false,
   contributors: [],
   audioInfo: null,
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

function errorEvent(error: Error): Event {
   const event = new Event('error');
   Object.defineProperties(event, {
      error: { value: error },
      message: { value: error.message },
   });
   return event;
}

function postOfType(worker: FakeWorker, type: IMapWorkerRequest['type']): PostedMessage {
   const post = worker.posts.find((entry) => entry.message.type === type);
   if (!post) throw new Error(`Expected a ${type} worker message.`);
   return post;
}

function analysisPostOfType(worker: FakeWorker, type: 'analyze' | 'cancelAnalysis'): PostedMessage {
   const post = worker.posts.find((entry) => entry.message.type === type);
   if (!post) throw new Error(`Expected an ${type} worker message.`);
   return post;
}

function latestAnalysisPost(worker: FakeWorker): PostedMessage {
   const post = [...worker.posts].reverse().find((entry) => entry.message.type === 'analyze');
   if (!post) throw new Error('Expected an analyze worker message.');
   return post;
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
   const preload = postOfType(worker, 'preload').message;
   worker.emitMessage({ type: 'preloaded', requestId: preload.requestId });
   return { archive, promise, worker };
}

async function loadPrepared(
   client: MapWorkerClient,
   factory: FakeWorkerFactory,
): Promise<FakeWorker> {
   const started = beginLoad(client, factory);
   const worker = started.worker;
   const load = postOfType(worker, 'load').message as IMapWorkerLoadRequest;
   worker.emitMessage({ type: 'prepared', requestId: load.requestId, data: PREPARED });
   await expect(started.promise).resolves.toBe(PREPARED);
   return worker;
}

describe('MapWorkerClient transport lifecycle', () => {
   it.each(['error', 'timeout'] as const)(
      'propagates a shared worker %s to pending information and analysis',
      async (failure) => {
         vi.useFakeTimers();
         try {
            const factory = new FakeWorkerFactory();
            const client = new MapWorkerClient(factory.create);
            const worker = await loadPrepared(client, factory);
            const controller = new AbortController();
            const information = client.information(
               { characteristic: 'Standard', difficulty: 'Expert', rounding: 2, duration: null },
               controller.signal,
            );
            const analysis = client.analyze(analysisRequest(), controller.signal);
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
            for (const type of ['message', 'error', 'messageerror'] as const)
               expect(worker.listenerCount(type)).toBe(0);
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
         const factory = new FakeWorkerFactory();
         const client = new MapWorkerClient(factory.create);
         const controller = new AbortController();
         const load = client.load(new ArrayBuffer(8), LOAD_OPTIONS, controller.signal, 'old');
         const warmup = client.warmup();
         const information = client.information(
            { characteristic: 'Standard', difficulty: 'Expert', rounding: 2, duration: null },
            controller.signal,
         );
         const analysis = client.analyze(analysisRequest(), controller.signal);
         const rejections = [load, warmup, information, analysis].map((promise) =>
            expect(promise).rejects.toMatchObject({ name: 'AbortError' }),
         );
         const oldWorker = factory.workers[0];
         const postCount = oldWorker.posts.length;

         client.terminate();
         client.terminate();
         expect(vi.getTimerCount()).toBe(0);
         for (const type of ['message', 'error', 'messageerror'] as const)
            expect(oldWorker.listenerCount(type)).toBe(0);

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
         const preload = postOfType(worker, 'preload').message;
         worker.emitMessage({ type: 'preloaded', requestId: preload.requestId });
         const request = postOfType(worker, 'load').message;
         worker.emitMessage({ type: 'prepared', requestId: request.requestId, data: PREPARED });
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
      const factory = new FakeWorkerFactory();
      const client = new MapWorkerClient(factory.create);
      const progress: Extract<MapWorkerResponse, { type: 'progress' }>[] = [];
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

      const loadProgress = {
         type: 'progress' as const,
         requestId: load.requestId,
         completed: 1,
         total: 2,
         percentage: 50,
         status: 'Parsing',
      };
      const wrongProgress = { ...loadProgress, requestId: 'other-load' };
      const audioBuffer = new ArrayBuffer(4);
      worker.emitMessage(wrongProgress);
      worker.emitMessage(loadProgress);
      worker.emitMessage({ type: 'audio', requestId: 'other-load', audio: new ArrayBuffer(2) });
      worker.emitMessage({ type: 'audio', requestId: load.requestId, audio: audioBuffer });
      worker.emitMessage({ type: 'prepared', requestId: 'other-load', data: PREPARED });
      worker.emitMessage({ type: 'prepared', requestId: load.requestId, data: PREPARED });

      await expect(started.promise).resolves.toBe(PREPARED);
      expect(progress).toEqual([loadProgress]);
      expect(audio).toEqual([audioBuffer]);
      expect(worker.listenerCount('message')).toBe(0);
      expect(worker.listenerCount('error')).toBe(0);
      expect(worker.listenerCount('messageerror')).toBe(0);
      expect(worker.terminated).toBe(false);
   });

   it('rejects an already-aborted load without creating a worker request or posting', async () => {
      const factory = new FakeWorkerFactory();
      const client = new MapWorkerClient(factory.create);
      const controller = new AbortController();
      controller.abort();

      const promise = client.load(new ArrayBuffer(8), LOAD_OPTIONS, controller.signal, 'load-1');

      await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
      expect(factory.calls).toBe(0);
      expect(factory.workers).toHaveLength(0);
   });

   it('posts one transport cancel on analysis abort and ignores late responses', async () => {
      const factory = new FakeWorkerFactory();
      const client = new MapWorkerClient(factory.create);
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
      expect(worker.listenerCount('message')).toBe(0);
      expect(worker.listenerCount('error')).toBe(0);
      expect(worker.listenerCount('messageerror')).toBe(0);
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
      worker.emitMessage({ type: 'complete', requestId: analyze.requestId, snapshot: SNAPSHOT });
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
      const factory = new FakeWorkerFactory();
      const client = new MapWorkerClient(factory.create);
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
      expect(worker.listenerCount('message')).toBe(0);
      expect(worker.listenerCount('error')).toBe(0);
      expect(worker.listenerCount('messageerror')).toBe(0);
   });

   it.each(['error', 'messageerror'] as const)(
      'terminates and cleans up a load worker after %s',
      async (eventType) => {
         const factory = new FakeWorkerFactory();
         const client = new MapWorkerClient(factory.create);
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
         expect(worker.listenerCount('message')).toBe(0);
         expect(worker.listenerCount('error')).toBe(0);
         expect(worker.listenerCount('messageerror')).toBe(0);
      },
   );

   it('terminates and detaches an analysis worker after a worker error', async () => {
      const factory = new FakeWorkerFactory();
      const client = new MapWorkerClient(factory.create);
      const worker = await loadPrepared(client, factory);
      const promise = client.analyze(analysisRequest(), new AbortController().signal);

      worker.emit('error', errorEvent(new Error('analysis failed')));

      await expect(promise).rejects.toThrow('analysis failed');
      expect(worker.terminated).toBe(true);
      expect(worker.listenerCount('message')).toBe(0);
      expect(worker.listenerCount('error')).toBe(0);
      expect(worker.listenerCount('messageerror')).toBe(0);
      await expect(client.analyze(analysisRequest(), new AbortController().signal)).rejects.toThrow(
         'No loaded map worker is available.',
      );
   });

   it('cleans up an analysis messageerror without terminating the shared worker', async () => {
      const factory = new FakeWorkerFactory();
      const client = new MapWorkerClient(factory.create);
      const worker = await loadPrepared(client, factory);
      const first = client.analyze(analysisRequest(), new AbortController().signal);
      const firstRequest = latestAnalysisPost(worker).message as IAnalysisWorkerRequest;

      worker.emit('messageerror');

      await expect(first).rejects.toThrow('Analysis worker message could not be decoded.');
      expect(worker.terminated).toBe(false);
      expect(worker.listenerCount('message')).toBe(0);
      expect(worker.listenerCount('error')).toBe(0);
      expect(worker.listenerCount('messageerror')).toBe(0);

      const second = client.analyze(analysisRequest(), new AbortController().signal);
      const secondRequest = latestAnalysisPost(worker).message as IAnalysisWorkerRequest;
      worker.emitMessage({
         type: 'complete',
         requestId: firstRequest.requestId,
         snapshot: SNAPSHOT,
      });
      worker.emitMessage({
         type: 'complete',
         requestId: secondRequest.requestId,
         snapshot: SNAPSHOT,
      });
      await expect(second).resolves.toBe(SNAPSHOT);
      expect(worker.terminated).toBe(false);
   });

   it('keeps the loaded worker alive for a matching analysis request', async () => {
      const factory = new FakeWorkerFactory();
      const client = new MapWorkerClient(factory.create);
      const worker = await loadPrepared(client, factory);
      expect(worker.terminated).toBe(false);
      expect(factory.calls).toBe(1);
      expect(factory.workers).toEqual([worker]);

      const progress: IAnalysisProgress[] = [];
      const promise = client.analyze(
         analysisRequest((value) => progress.push(value)),
         new AbortController().signal,
      );
      const analyze = analysisPostOfType(worker, 'analyze').message as IAnalysisWorkerRequest;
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
      worker.emitMessage({ type: 'complete', requestId: analyze.requestId, snapshot: SNAPSHOT });

      await expect(promise).resolves.toBe(SNAPSHOT);
      expect(progress).toEqual([matchingProgress]);
      expect(worker.terminated).toBe(false);
      expect(factory.calls).toBe(1);
      expect(factory.workers[0]).toBe(worker);
      expect(worker.listenerCount('message')).toBe(0);
      expect(worker.listenerCount('error')).toBe(0);
      expect(worker.listenerCount('messageerror')).toBe(0);
   });

   it('terminates a load worker when its absolute deadline expires', async () => {
      vi.useFakeTimers();
      try {
         const factory = new FakeWorkerFactory();
         const client = new MapWorkerClient(factory.create);
         const started = beginLoad(client, factory);
         const rejection = expect(started.promise).rejects.toThrow('Worker timed out.');

         await vi.advanceTimersByTimeAsync(120_000);

         await rejection;
         expect(started.worker.terminated).toBe(true);
         expect(started.worker.listenerCount('message')).toBe(0);
         expect(started.worker.listenerCount('error')).toBe(0);
         expect(started.worker.listenerCount('messageerror')).toBe(0);
      } finally {
         vi.useRealTimers();
      }
   });

   it('terminates and invalidates an analysis worker when its absolute deadline expires', async () => {
      vi.useFakeTimers();
      try {
         const factory = new FakeWorkerFactory();
         const client = new MapWorkerClient(factory.create);
         const worker = await loadPrepared(client, factory);
         const promise = client.analyze(analysisRequest(), new AbortController().signal);
         const rejection = expect(promise).rejects.toThrow('Worker timed out.');

         await vi.advanceTimersByTimeAsync(120_000);

         await rejection;
         expect(worker.terminated).toBe(true);
         await expect(
            client.analyze(analysisRequest(), new AbortController().signal),
         ).rejects.toThrow('No loaded map worker is available.');
      } finally {
         vi.useRealTimers();
      }
   });

   it('clears load deadlines after success and abort', async () => {
      vi.useFakeTimers();
      try {
         const factory = new FakeWorkerFactory();
         const client = new MapWorkerClient(factory.create);
         const started = beginLoad(client, factory);
         const load = postOfType(started.worker, 'load').message as IMapWorkerLoadRequest;
         started.worker.emitMessage({
            type: 'prepared',
            requestId: load.requestId,
            data: PREPARED,
         });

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
         const factory = new FakeWorkerFactory();
         const client = new MapWorkerClient(factory.create);
         const started = beginLoad(client, factory);
         const load = postOfType(started.worker, 'load').message as IMapWorkerLoadRequest;
         const rejection = expect(started.promise).rejects.toThrow('Worker timed out.');

         await vi.advanceTimersByTimeAsync(60_000);
         started.worker.emitMessage({
            type: 'progress',
            requestId: load.requestId,
            completed: 1,
            total: 2,
            percentage: 50,
            status: 'Parsing',
         });
         await vi.advanceTimersByTimeAsync(60_000);

         await rejection;
         expect(started.worker.terminated).toBe(true);
      } finally {
         vi.useRealTimers();
      }
   });
});
