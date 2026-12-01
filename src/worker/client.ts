import type {
   IMapWorkerInformationRequest,
   IMapWorkerGameplayDiffRequest,
   IMapWorkerGameplaySnapshotRequest,
   IMapWorkerRequest,
   MapWorkerResponse,
   IPreparedMapDto,
   ISerializedWorkerError,
} from './protocol.ts';
import type {
   IGameplayDiff,
   IGameplayDiffRequest,
   IGameplaySnapshot,
   IGameplaySnapshotRequest,
} from '../types/gameplayDiff.ts';
import type { ILoadSettingsSnapshot } from '../core/load/contracts.ts';
import type {
   AnalysisWorkerRequest,
   AnalysisWorkerResponse,
   IAnalysisWorkerRequest,
} from './analysisProtocol.ts';
import type { IAnalysisProgress, IAnalysisSnapshot } from '../types/checks/contracts.ts';
import type { IInformationData, IInformationRequest } from '../types/information.ts';

export interface IMapWorkerCallbacks {
   readonly onProgress?: (progress: Extract<MapWorkerResponse, { type: 'progress' }>) => void;
   readonly onAudio?: (audio: ArrayBuffer) => void;
}

export interface IWorkerLike {
   postMessage(message: IMapWorkerRequest | AnalysisWorkerRequest, transfer?: Transferable[]): void;
   terminate(): void;
   addEventListener(
      type: 'message' | 'error' | 'messageerror',
      listener: (event: Event) => void,
   ): void;
   removeEventListener(
      type: 'message' | 'error' | 'messageerror',
      listener: (event: Event) => void,
   ): void;
}

export type MapWorkerFactory = () => IWorkerLike;
export interface IAnalysisRequest extends Omit<IAnalysisWorkerRequest, 'type' | 'requestId'> {
   readonly onProgress?: (progress: IAnalysisProgress) => void;
}

let requestSequence = 0;
const WORKER_REQUEST_TIMEOUT_MS = 120_000;

interface IWorkerMessageShape {
   readonly [key: string]: unknown;
   readonly requestId?: unknown;
   readonly type?: unknown;
   readonly completed?: unknown;
   readonly total?: unknown;
   readonly percentage?: unknown;
   readonly status?: unknown;
   readonly data?: unknown;
   readonly mimeType?: unknown;
   readonly info?: unknown;
   readonly beatmaps?: unknown;
   readonly nested?: unknown;
   readonly contributors?: unknown;
   readonly cover?: unknown;
   readonly audioInfo?: unknown;
   readonly summary?: unknown;
   readonly rows?: unknown;
   readonly audio?: unknown;
   readonly error?: unknown;
   readonly name?: unknown;
   readonly message?: unknown;
   readonly stack?: unknown;
   readonly progress?: unknown;
   readonly snapshot?: unknown;
   readonly diff?: unknown;
   readonly _image?: unknown;
}

function createAbortError(): DOMException {
   return new DOMException('The operation was aborted.', 'AbortError');
}

function createWorkerTimeoutError(): Error {
   return new Error('Worker timed out.');
}

function createWorkerError(error: ISerializedWorkerError): Error {
   const result = new Error(error.message);
   result.name = error.name;
   if (error.stack) result.stack = error.stack;
   return result;
}

function createWorkerEventError(event: Event, fallback: string): Error {
   const error = event as ErrorEvent;
   return error.error instanceof Error ? error.error : new Error(error.message || fallback);
}

function isMessageObject(value: unknown): value is IWorkerMessageShape {
   return typeof value === 'object' && value !== null;
}

function isJsonValue(value: unknown): boolean {
   if (
      value === null ||
      typeof value === 'boolean' ||
      typeof value === 'string' ||
      (typeof value === 'number' && Number.isFinite(value))
   )
      return true;
   if (Array.isArray(value)) return value.every(isJsonValue);
   return isMessageObject(value) && Object.values(value).every(isJsonValue);
}

function isGameplaySelection(value: unknown): boolean {
   return (
      isMessageObject(value) &&
      typeof value.characteristic === 'string' &&
      typeof value.difficulty === 'string'
   );
}

function isGameplayObject(value: unknown): boolean {
   return (
      isMessageObject(value) &&
      ['note', 'bomb', 'obstacle', 'arc', 'chain', 'njs'].includes(String(value.kind)) &&
      typeof value.index === 'number' &&
      Number.isInteger(value.index) &&
      value.index >= 0 &&
      typeof value.beat === 'number' &&
      Number.isFinite(value.beat) &&
      isMessageObject(value.fields) &&
      isJsonValue(value.fields)
   );
}

function isGameplaySnapshot(value: unknown): value is IGameplaySnapshot {
   return (
      isMessageObject(value) &&
      typeof value.loadId === 'string' &&
      isGameplaySelection(value.selection) &&
      Array.isArray(value.objects) &&
      value.objects.every(isGameplayObject)
   );
}

function isGameplayDiff(value: unknown): value is IGameplayDiff {
   if (
      !isMessageObject(value) ||
      !isMessageObject(value.counts) ||
      !isMessageObject(value.groupCounts) ||
      !Array.isArray(value.changes) ||
      !Array.isArray(value.timeGroups)
   )
      return false;
   const nonNegativeInteger = (candidate: unknown) =>
      typeof candidate === 'number' && Number.isInteger(candidate) && candidate >= 0;
   const isStatus = (candidate: unknown) =>
      candidate === 'added' || candidate === 'removed' || candidate === 'modified';
   const counts = value.counts;
   const groupCounts = value.groupCounts;
   if (!(
      nonNegativeInteger(counts.added) &&
      nonNegativeInteger(counts.removed) &&
      nonNegativeInteger(counts.modified) &&
      nonNegativeInteger(counts.unchanged) &&
      nonNegativeInteger(groupCounts.added) &&
      nonNegativeInteger(groupCounts.removed) &&
      nonNegativeInteger(groupCounts.modified) &&
      nonNegativeInteger(value.beforeCount) &&
      nonNegativeInteger(value.afterCount) &&
      nonNegativeInteger(value.omittedChanges) &&
      value.changes.length <= 1_000 &&
      value.changes.every(
         (change) =>
            isMessageObject(change) &&
            isStatus(change.status) &&
            ['note', 'bomb', 'obstacle', 'arc', 'chain', 'njs'].includes(String(change.kind)) &&
            typeof change.beat === 'number' &&
            Number.isFinite(change.beat) &&
            Array.isArray(change.changedFields) &&
            change.changedFields.every((field) => typeof field === 'string') &&
            (change.before === undefined ||
               isGameplayObject({ ...change.before, kind: change.kind })) &&
            (change.after === undefined ||
               isGameplayObject({ ...change.after, kind: change.kind })),
      ) &&
      value.timeGroups.every(
         (group) =>
            isMessageObject(group) &&
            typeof group.beat === 'number' &&
            Number.isFinite(group.beat) &&
            isStatus(group.status) &&
            nonNegativeInteger(group.omittedChanges),
      )
   ))
      return false;

   const validatedCounts = counts as unknown as IGameplayDiff['counts'];
   const validatedGroupCounts = groupCounts as unknown as IGameplayDiff['groupCounts'];
   const changes = value.changes as unknown as IGameplayDiff['changes'];
   const timeGroups = value.timeGroups as unknown as IGameplayDiff['timeGroups'];
   const beforeCount = value.beforeCount as number;
   const afterCount = value.afterCount as number;
   const omittedChanges = value.omittedChanges as number;
   const objectChangeCount =
      validatedCounts.added + validatedCounts.removed + validatedCounts.modified;
   const groupCount =
      validatedGroupCounts.added + validatedGroupCounts.removed + validatedGroupCounts.modified;
   if (
      beforeCount !==
         validatedCounts.unchanged + validatedCounts.modified + validatedCounts.removed ||
      afterCount !== validatedCounts.unchanged + validatedCounts.modified + validatedCounts.added ||
      objectChangeCount !== changes.length + omittedChanges ||
      groupCount > objectChangeCount ||
      timeGroups.length > groupCount
   )
      return false;

   const changeBeats = new Set(changes.map((change) => change.beat));
   const groupBeats = new Set<number>();
   const displayedStatuses = { added: 0, removed: 0, modified: 0 };
   let previousBeat = -Infinity;
   let representedObjectChanges = 0;
   let representedOmittedChanges = 0;
   for (const group of timeGroups) {
      if (group.beat <= previousBeat || !changeBeats.has(group.beat)) return false;
      previousBeat = group.beat;
      groupBeats.add(group.beat);
      displayedStatuses[group.status]++;
      representedOmittedChanges += group.omittedChanges;
      representedObjectChanges +=
         changes.filter((change) => change.beat === group.beat).length + group.omittedChanges;
   }
   return (
      changeBeats.size === groupBeats.size &&
      [...changeBeats].every((beat) => groupBeats.has(beat)) &&
      displayedStatuses.added <= validatedGroupCounts.added &&
      displayedStatuses.removed <= validatedGroupCounts.removed &&
      displayedStatuses.modified <= validatedGroupCounts.modified &&
      representedOmittedChanges <= omittedChanges &&
      representedObjectChanges <= objectChangeCount &&
      (omittedChanges !== 0 || groupCount === timeGroups.length)
   );
}

function isImageData(value: unknown): boolean {
   return (
      isMessageObject(value) &&
      'data' in value &&
      value.data instanceof ArrayBuffer &&
      'mimeType' in value &&
      typeof value.mimeType === 'string'
   );
}

function isWorkerResponse(value: unknown): value is MapWorkerResponse {
   if (!isMessageObject(value) || !('requestId' in value) || typeof value.requestId !== 'string')
      return false;
   switch (value.type) {
      case 'progress':
         return (
            typeof value.completed === 'number' &&
            typeof value.total === 'number' &&
            typeof value.percentage === 'number' &&
            typeof value.status === 'string'
         );
      case 'prepared':
         return (
            isMessageObject(value.data) &&
            'info' in value.data &&
            isMessageObject(value.data.info) &&
            Array.isArray(value.data.beatmaps) &&
            typeof value.data.nested === 'boolean' &&
            Array.isArray(value.data.contributors) &&
            value.data.contributors.every(
               (contributor) =>
                  isMessageObject(contributor) &&
                  '_image' in contributor &&
                  (contributor._image === null || isImageData(contributor._image)),
            ) &&
            'audioInfo' in value.data &&
            (value.data.cover === undefined || isImageData(value.data.cover)) &&
            (value.data.audioInfo === null || isMessageObject(value.data.audioInfo))
         );
      case 'audio':
         return value.audio instanceof ArrayBuffer;
      case 'information':
         return (
            isMessageObject(value.data) &&
            'summary' in value.data &&
            (value.data.summary === null || isMessageObject(value.data.summary)) &&
            Array.isArray(value.data.rows)
         );
      case 'preloaded':
         return true;
      case 'gameplaySnapshot':
         return isGameplaySnapshot(value.snapshot);
      case 'gameplayDiff':
         return isGameplayDiff(value.diff);
      case 'error':
         return (
            isMessageObject(value.error) &&
            'name' in value.error &&
            'message' in value.error &&
            typeof value.error.name === 'string' &&
            typeof value.error.message === 'string' &&
            (value.error.stack === undefined || typeof value.error.stack === 'string')
         );
      default:
         return false;
   }
}

function isAnalysisWorkerResponse(value: unknown): value is AnalysisWorkerResponse {
   if (!isMessageObject(value) || !('requestId' in value) || typeof value.requestId !== 'string')
      return false;
   switch (value.type) {
      case 'progress':
         return isMessageObject(value.progress);
      case 'complete':
         return isMessageObject(value.snapshot);
      case 'error':
         return (
            isMessageObject(value.error) &&
            'name' in value.error &&
            'message' in value.error &&
            typeof value.error.name === 'string' &&
            typeof value.error.message === 'string'
         );
      default:
         return false;
   }
}

const defaultWorkerFactory: MapWorkerFactory = () =>
   new Worker(new URL('./map.worker.ts', import.meta.url), { type: 'module' });

interface IWorkerRequestContext<T> {
   settle(callback: () => void): void;
   resolve(value: T | PromiseLike<T>): void;
   reject(reason?: unknown): void;
}

interface IWorkerRequestOptions<T> {
   readonly onStart?: (cancel: (reason?: unknown) => void) => void;
   readonly worker: IWorkerLike;
   readonly requestId: string;
   readonly signal?: AbortSignal;
   readonly errorMessage: string;
   readonly messageErrorMessage: string;
   readonly postMessage: () => void;
   readonly onMessage: (response: IWorkerMessageShape, context: IWorkerRequestContext<T>) => void;
   readonly onAbort?: (context: IWorkerRequestContext<T>) => void;
   readonly onTimeout?: (context: IWorkerRequestContext<T>) => void;
   readonly onCleanup?: () => void;
   readonly onFailure?: (reason: unknown) => void;
   readonly onWorkerError?: (reason: unknown) => void;
   readonly timeoutMs?: number;
}

function createWorkerRequest<T>(options: IWorkerRequestOptions<T>): Promise<T> {
   return new Promise<T>((resolve, rejectPromise) => {
      const reject = (reason?: unknown): void => {
         options.onFailure?.(reason);
         rejectPromise(reason);
      };
      let settled = false;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const cleanup = (): void => {
         if (timeout !== undefined) {
            clearTimeout(timeout);
            timeout = undefined;
         }
         options.signal?.removeEventListener('abort', onAbort);
         options.worker.removeEventListener('message', onMessage);
         options.worker.removeEventListener('error', onError);
         options.worker.removeEventListener('messageerror', onMessageError);
         options.onCleanup?.();
      };
      const settle = (callback: () => void): void => {
         if (settled) return;
         settled = true;
         cleanup();
         callback();
      };
      const context: IWorkerRequestContext<T> = { settle, resolve, reject };
      const onAbort = (): void => {
         if (settled) return;
         if (options.onAbort) return options.onAbort(context);
         settle(() => reject(createAbortError()));
      };
      const onTimeout = (): void => {
         if (settled) return;
         if (options.onTimeout) return options.onTimeout(context);
         settle(() => reject(createWorkerTimeoutError()));
      };
      const onMessage = (event: Event): void => {
         const response = (event as MessageEvent<unknown>).data;
         if (
            settled ||
            !isMessageObject(response) ||
            !('requestId' in response) ||
            response.requestId !== options.requestId
         )
            return;
         try {
            options.onMessage(response, context);
         } catch (error) {
            settle(() => reject(error));
         }
      };
      const onError = (event: Event): void => {
         const error = createWorkerEventError(event, options.errorMessage);
         settle(() => {
            options.onWorkerError?.(error);
            reject(error);
         });
      };
      const onMessageError = (): void =>
         settle(() => reject(new Error(options.messageErrorMessage)));

      const cancel = (reason: unknown = createAbortError()) => settle(() => rejectPromise(reason));
      options.onStart?.(cancel);
      options.worker.addEventListener('message', onMessage);
      options.worker.addEventListener('error', onError);
      options.worker.addEventListener('messageerror', onMessageError);
      if (options.signal) {
         options.signal.addEventListener('abort', onAbort, { once: true });
         if (options.signal.aborted) return onAbort();
      }
      if (options.timeoutMs !== undefined) timeout = setTimeout(onTimeout, options.timeoutMs);
      try {
         options.postMessage();
      } catch (error) {
         settle(() => reject(error));
      }
   });
}

export class MapWorkerClient {
   private readonly operations = new Map<IWorkerLike, Set<(reason?: unknown) => void>>();
   private worker: IWorkerLike | null = null;
   private warmedWorker: IWorkerLike | null = null;
   private warmupOperation: {
      readonly worker: IWorkerLike;
      readonly promise: Promise<void>;
   } | null = null;

   constructor(private readonly createWorker: MapWorkerFactory = defaultWorkerFactory) {}

   /** Terminates the current worker and rejects its pending requests with AbortError. */
   terminate(): void {
      if (this.worker) this.terminateWorker(this.worker);
   }

   private terminateWorker(worker: IWorkerLike, reason: unknown = createAbortError()): void {
      if (this.worker === worker) this.worker = null;
      if (this.warmedWorker === worker) this.warmedWorker = null;
      if (this.warmupOperation?.worker === worker) this.warmupOperation = null;
      const operations = this.operations.get(worker);
      this.operations.delete(worker);
      worker.terminate();
      for (const cancel of operations ?? []) cancel(reason);
   }

   private request<T>(options: IWorkerRequestOptions<T>): Promise<T> {
      let cancel: (reason?: unknown) => void;
      return createWorkerRequest({
         ...options,
         onWorkerError: (reason) => this.terminateWorker(options.worker, reason),
         onStart: (operationCancel) => {
            cancel = operationCancel;
            let operations = this.operations.get(options.worker);
            if (!operations) this.operations.set(options.worker, (operations = new Set()));
            operations.add(cancel);
         },
         onCleanup: () => {
            const operations = this.operations.get(options.worker);
            operations?.delete(cancel);
            if (operations?.size === 0) this.operations.delete(options.worker);
            options.onCleanup?.();
         },
      });
   }

   private ensureWorker(): IWorkerLike {
      this.worker ??= this.createWorker();
      return this.worker;
   }

   async warmup(): Promise<void> {
      const worker = this.ensureWorker();
      if (this.warmedWorker === worker) return;
      if (this.warmupOperation?.worker === worker) return this.warmupOperation.promise;

      const requestId = `${Date.now()}-${++requestSequence}`;
      const request: IMapWorkerRequest = { type: 'preload', requestId };
      const promise = this.request<void>({
         worker,
         requestId,
         errorMessage: 'Worker preload error',
         messageErrorMessage: 'Worker preload response could not be decoded.',
         postMessage: () => worker.postMessage(request),
         onCleanup: () => {
            if (this.warmupOperation?.worker === worker) this.warmupOperation = null;
         },
         onMessage: (response, { settle, resolve, reject }) => {
            if (!isWorkerResponse(response))
               return settle(() => reject(new Error('Invalid preload worker response.')));
            if (response.type === 'error')
               return settle(() => reject(createWorkerError(response.error)));
            if (response.type !== 'preloaded') return;
            settle(() => {
               this.warmedWorker = worker;
               resolve();
            });
         },
      });
      this.warmupOperation = { worker, promise };
      return promise;
   }

   load(
      archive: ArrayBuffer,
      options: ILoadSettingsSnapshot,
      signal: AbortSignal,
      loadId: string,
      callbacks: IMapWorkerCallbacks = {},
   ): Promise<IPreparedMapDto> {
      if (signal.aborted) return Promise.reject(createAbortError());
      const worker = this.ensureWorker();
      void this.warmup().catch(() => {});
      const requestId = `${Date.now()}-${++requestSequence}`;
      const request: IMapWorkerRequest = { type: 'load', requestId, loadId, archive, options };
      let audioReceived = false;
      return this.request<IPreparedMapDto>({
         worker,
         requestId,
         signal,
         errorMessage: 'Worker error',
         messageErrorMessage: 'Worker message could not be decoded.',
         timeoutMs: WORKER_REQUEST_TIMEOUT_MS,
         postMessage: () => worker.postMessage(request, [archive]),
         onFailure: (reason) => {
            if (this.worker === worker) this.terminateWorker(worker, reason);
         },
         onMessage: (response, { settle, resolve, reject }) => {
            if (!isWorkerResponse(response))
               return settle(() => reject(new Error('Invalid worker response.')));
            if (response.type === 'progress') return callbacks.onProgress?.(response);
            if (response.type === 'error')
               return settle(() => reject(createWorkerError(response.error)));
            if (response.type === 'audio') {
               if (audioReceived)
                  return settle(() => reject(new Error('Received multiple audio responses.')));
               audioReceived = true;
               callbacks.onAudio?.(response.audio);
               return;
            }
            if (response.type !== 'prepared')
               return settle(() => reject(new Error('Unexpected worker response.')));
            settle(() => resolve(response.data));
         },
      });
   }

   information(request: IInformationRequest, signal: AbortSignal): Promise<IInformationData> {
      const worker = this.worker;
      if (!worker) return Promise.reject(new Error('No loaded map worker is available.'));
      const requestId = `${Date.now()}-${++requestSequence}`;
      const message: IMapWorkerInformationRequest = {
         type: 'information',
         requestId,
         ...request,
      };
      return this.request<IInformationData>({
         worker,
         requestId,
         signal,
         errorMessage: 'Information worker error',
         messageErrorMessage: 'Information worker message could not be decoded.',
         postMessage: () => worker.postMessage(message),
         onMessage: (response, { settle, resolve, reject }) => {
            if (!isWorkerResponse(response))
               return settle(() => reject(new Error('Invalid information worker response.')));
            if (response.type === 'error')
               return settle(() => reject(createWorkerError(response.error)));
            if (response.type !== 'information') return;
            settle(() => resolve(response.data));
         },
      });
   }

   analyze(request: IAnalysisRequest, signal: AbortSignal): Promise<IAnalysisSnapshot> {
      if (signal.aborted) return Promise.reject(createAbortError());
      const worker = this.worker;
      if (!worker) return Promise.reject(new Error('No loaded map worker is available.'));
      const requestId = `${Date.now()}-${++requestSequence}`;
      const message: IAnalysisWorkerRequest = {
         type: 'analyze',
         requestId,
         parameters: request.parameters,
         scope: request.scope,
         selection: request.selection,
         run: request.run,
         audioDuration: request.audioDuration,
         load: request.load,
         facts: request.facts,
         batchSize: request.batchSize,
         progressMode: request.onProgress ? request.progressMode : 'none',
      };
      return this.request<IAnalysisSnapshot>({
         worker,
         requestId,
         signal,
         errorMessage: 'Analysis worker error',
         messageErrorMessage: 'Analysis worker message could not be decoded.',
         timeoutMs: WORKER_REQUEST_TIMEOUT_MS,
         postMessage: () => worker.postMessage(message),
         onAbort: ({ settle, reject }) => {
            try {
               worker.postMessage({ type: 'cancelAnalysis', requestId });
            } finally {
               settle(() => reject(createAbortError()));
            }
         },
         onTimeout: ({ settle, reject }) => {
            const error = createWorkerTimeoutError();
            settle(() => {
               this.terminateWorker(worker, error);
               reject(error);
            });
         },
         onMessage: (response, { settle, resolve, reject }) => {
            if (!isAnalysisWorkerResponse(response))
               return settle(() => reject(new Error('Invalid analysis worker response.')));
            if (response.type === 'progress') return request.onProgress?.(response.progress);
            if (response.type === 'error')
               return settle(() => reject(createWorkerError(response.error)));
            settle(() => resolve(response.snapshot));
         },
      });
   }

   /**
    * Returns normalized gameplay data for a difficulty retained by the loaded-map worker.
    * Aborting rejects with AbortError and leaves the loaded map intact.
    */
   gameplaySnapshot(
      request: IGameplaySnapshotRequest,
      signal: AbortSignal,
   ): Promise<IGameplaySnapshot> {
      if (signal.aborted) return Promise.reject(createAbortError());
      const worker = this.worker;
      if (!worker) return Promise.reject(new Error('No loaded map worker is available.'));
      const requestId = `${Date.now()}-${++requestSequence}`;
      const message: IMapWorkerGameplaySnapshotRequest = {
         type: 'gameplaySnapshot',
         requestId,
         ...request,
      };
      return this.request<IGameplaySnapshot>({
         worker,
         requestId,
         signal,
         errorMessage: 'Gameplay snapshot worker error',
         messageErrorMessage: 'Gameplay snapshot worker message could not be decoded.',
         timeoutMs: WORKER_REQUEST_TIMEOUT_MS,
         postMessage: () => worker.postMessage(message),
         onMessage: (response, { settle, resolve, reject }) => {
            if (!isWorkerResponse(response))
               return settle(() => reject(new Error('Invalid gameplay snapshot worker response.')));
            if (response.type === 'error')
               return settle(() => reject(createWorkerError(response.error)));
            if (response.type !== 'gameplaySnapshot') return;
            settle(() => resolve(response.snapshot));
         },
      });
   }

   /**
    * Compares gameplay in the loaded baseline with a loaded selection or supplied snapshot.
    * Aborting stops awaiting the response without terminating the retained map worker.
    */
   compareGameplay(request: IGameplayDiffRequest, signal: AbortSignal): Promise<IGameplayDiff> {
      if (signal.aborted) return Promise.reject(createAbortError());
      const worker = this.worker;
      if (!worker) return Promise.reject(new Error('No loaded map worker is available.'));
      const requestId = `${Date.now()}-${++requestSequence}`;
      const message: IMapWorkerGameplayDiffRequest = {
         type: 'compareGameplay',
         requestId,
         ...request,
      };
      return this.request<IGameplayDiff>({
         worker,
         requestId,
         signal,
         errorMessage: 'Gameplay comparison worker error',
         messageErrorMessage: 'Gameplay comparison worker message could not be decoded.',
         timeoutMs: WORKER_REQUEST_TIMEOUT_MS,
         postMessage: () => worker.postMessage(message),
         onMessage: (response, { settle, resolve, reject }) => {
            if (!isWorkerResponse(response))
               return settle(() =>
                  reject(new Error('Invalid gameplay comparison worker response.')),
               );
            if (response.type === 'error')
               return settle(() => reject(createWorkerError(response.error)));
            if (response.type !== 'gameplayDiff') return;
            settle(() => resolve(response.diff));
         },
      });
   }
}
