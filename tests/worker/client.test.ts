import { describe, expect, it } from 'vitest';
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
import type { IAnalysisSnapshot } from '../../src/types/checks/contracts.ts';
import type {
   IMapWorkerLoadRequest,
   IMapWorkerRequest,
   IPreparedMapDto,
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
   readonly create = (): FakeWorker => {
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

function analysisRequest(): IAnalysisRequest {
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
   };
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

describe('MapWorkerClient result transport', () => {
   it('delivers map data and audio only for the requested load', async () => {
      const { client, factory } = createClient();
      const audio: ArrayBuffer[] = [];
      const started = beginLoad(client, factory, {
         onAudio: (value) => audio.push(value),
      });
      const worker = started.worker;
      const load = postOfType(worker, 'load').message as IMapWorkerLoadRequest;
      const archive = started.archive;
      expect(load.loadId).toBe('load-1');
      expect(load.archive).toBe(archive);
      expect(postOfType(worker, 'load').transfer).toEqual([archive]);

      const audioBuffer = new ArrayBuffer(4);
      worker.emitMessage({ type: 'audio', requestId: 'other-load', audio: new ArrayBuffer(2) });
      worker.emitMessage({ type: 'audio', requestId: load.requestId, audio: audioBuffer });
      worker.emitMessage({
         type: 'prepared',
         requestId: 'other-load',
         data: { ...PREPARED, nested: true },
      });
      completeLoad(worker);

      await expect(started.promise).resolves.toBe(PREPARED);
      expect(audio).toEqual([audioBuffer]);
      expectRequestListenersCleared(worker, 1);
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
});
