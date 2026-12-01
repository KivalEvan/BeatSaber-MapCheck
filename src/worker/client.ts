import { isJsonValue, isNonNegativeInteger } from '../utils/json.ts';
import { BEATMAP_SCHEMA_ERROR, BeatmapSchemaError } from '../beatmap/loading/schemaError.ts';
import type {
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
import {
   PACKED_LOCATION_TRANSPORT,
   type AnalysisWorkerRequest,
   type AnalysisWorkerResponse,
   type IAnalysisWorkerRequest,
} from './analysisProtocol.ts';
import { readAnalysisSnapshot } from './packedLocations.ts';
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
export interface IAnalysisRequest extends Omit<
   IAnalysisWorkerRequest,
   'type' | 'requestId' | 'locationTransport'
> {
   readonly onProgress?: (progress: IAnalysisProgress) => void;
}

let requestSequence = 0;
const WORKER_REQUEST_TIMEOUT_MS = 120_000;

type IWorkerMessageShape = Record<string, unknown>;

function createAbortError(): DOMException {
   return new DOMException('The operation was aborted.', 'AbortError');
}

function createWorkerTimeoutError(): Error {
   return new Error('Worker timed out.');
}

function createWorkerError(error: ISerializedWorkerError): Error {
   const result =
      error.code === BEATMAP_SCHEMA_ERROR
         ? new BeatmapSchemaError(error.message)
         : new Error(error.message);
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

function hasWorkerErrorFields(error: unknown): error is IWorkerMessageShape {
   return (
      isMessageObject(error) &&
      'name' in error &&
      'message' in error &&
      typeof error.name === 'string' &&
      typeof error.message === 'string'
   );
}

function isGameplaySelection(value: unknown): boolean {
   return (
      isMessageObject(value) &&
      typeof value.characteristic === 'string' &&
      typeof value.difficulty === 'string'
   );
}

const gameplayKinds = ['note', 'bomb', 'obstacle', 'arc', 'chain', 'njs'];

function isGameplayObject(value: unknown): boolean {
   return (
      isMessageObject(value) &&
      gameplayKinds.includes(String(value.kind)) &&
      isNonNegativeInteger(value.index) &&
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

function isGameplayCounts(
   value: unknown,
): value is IWorkerMessageShape & IGameplayDiff['groupCounts'] {
   return (
      isMessageObject(value) &&
      isNonNegativeInteger(value.added) &&
      isNonNegativeInteger(value.removed) &&
      isNonNegativeInteger(value.modified)
   );
}

function isGameplayDiff(value: unknown): value is IGameplayDiff {
   if (!isMessageObject(value)) return false;
   const { counts, groupCounts, beforeCount, afterCount, changes, timeGroups, omittedChanges } =
      value;
   const isStatus = (candidate: unknown) =>
      candidate === 'added' || candidate === 'removed' || candidate === 'modified';
   if (
      !isGameplayCounts(counts) ||
      !isNonNegativeInteger(counts.unchanged) ||
      !isGameplayCounts(groupCounts) ||
      !isNonNegativeInteger(beforeCount) ||
      !isNonNegativeInteger(afterCount) ||
      !isNonNegativeInteger(omittedChanges) ||
      !Array.isArray(changes) ||
      changes.length > 1_000 ||
      !Array.isArray(timeGroups) ||
      !changes.every(
         (change) =>
            isMessageObject(change) &&
            isStatus(change.status) &&
            gameplayKinds.includes(String(change.kind)) &&
            Number.isFinite(change.beat) &&
            Array.isArray(change.changedFields) &&
            change.changedFields.every((field) => typeof field === 'string') &&
            (change.before === undefined ||
               isGameplayObject({ ...change.before, kind: change.kind })) &&
            (change.after === undefined ||
               isGameplayObject({ ...change.after, kind: change.kind })),
      ) ||
      !timeGroups.every(
         (group) =>
            isMessageObject(group) &&
            Number.isFinite(group.beat) &&
            isStatus(group.status) &&
            isNonNegativeInteger(group.omittedChanges),
      )
   )
      return false;

   const objectChangeCount = counts.added + counts.removed + counts.modified;
   const groupCount = groupCounts.added + groupCounts.removed + groupCounts.modified;
   if (
      beforeCount !== counts.unchanged + counts.modified + counts.removed ||
      afterCount !== counts.unchanged + counts.modified + counts.added ||
      objectChangeCount !== changes.length + omittedChanges ||
      groupCount > objectChangeCount ||
      timeGroups.length > groupCount
   )
      return false;

   const changesByBeat = new Map<number, number>();
   changes.forEach(({ beat }) => changesByBeat.set(beat, (changesByBeat.get(beat) ?? 0) + 1));
   const displayedStatuses = { added: 0, removed: 0, modified: 0 };
   let previousBeat = -Infinity;
   let representedDetails = 0;
   let representedObjectChanges = 0;
   let representedOmittedChanges = 0;
   for (const group of timeGroups as IGameplayDiff['timeGroups']) {
      const changesAtBeat = changesByBeat.get(group.beat);
      if (group.beat <= previousBeat || changesAtBeat === undefined) return false;
      previousBeat = group.beat;
      displayedStatuses[group.status]++;
      representedDetails += changesAtBeat;
      representedOmittedChanges += group.omittedChanges;
      representedObjectChanges += changesAtBeat + group.omittedChanges;
   }
   // The groups are unique and each beat contributes its full count of detail rows.
   return (
      representedDetails === changes.length &&
      displayedStatuses.added <= groupCounts.added &&
      displayedStatuses.removed <= groupCounts.removed &&
      displayedStatuses.modified <= groupCounts.modified &&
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
            hasWorkerErrorFields(value.error) &&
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
         return hasWorkerErrorFields(value.error);
      default:
         return false;
   }
}

const defaultWorkerFactory: MapWorkerFactory = () =>
   new Worker(new URL('./map.worker.ts', import.meta.url), { type: 'module' });

type WorkerRequest = IMapWorkerRequest | IAnalysisWorkerRequest;
type WorkerCommand = WorkerRequest['type'];
type WorkerResponse = MapWorkerResponse | AnalysisWorkerResponse;
type ResponseFor<Command extends WorkerCommand> = Command extends 'analyze'
   ? AnalysisWorkerResponse
   : MapWorkerResponse;
type WorkerResponseOf<Response extends WorkerResponse, Type extends Response['type']> = Extract<
   Response,
   { type: Type }
>;

function isResponseFor<Command extends WorkerCommand>(
   response: IWorkerMessageShape,
   command: Command,
): response is IWorkerMessageShape & ResponseFor<Command> {
   return command === 'analyze' ? isAnalysisWorkerResponse(response) : isWorkerResponse(response);
}

function matchesResponseType<Response extends WorkerResponse, Type extends Response['type']>(
   response: Response,
   type: Type,
): response is WorkerResponseOf<Response, Type> {
   return response.type === type;
}

const requestLabels = {
   load: ['Worker', 'worker'],
   preload: ['Worker preload', 'preload worker'],
   information: ['Information worker', 'information worker'],
   gameplaySnapshot: ['Gameplay snapshot worker', 'gameplay snapshot worker'],
   compareGameplay: ['Gameplay comparison worker', 'gameplay comparison worker'],
   analyze: ['Analysis worker', 'analysis worker'],
} as const satisfies Record<WorkerCommand, readonly [worker: string, response: string]>;

interface IWorkerRequestOptions<Response extends WorkerResponse> {
   readonly signal?: AbortSignal;
   readonly transfer?: Transferable[];
   readonly onUpdate?: (response: Response) => void;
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

   private ensureWorker(): IWorkerLike {
      this.worker ??= this.createWorker();
      return this.worker;
   }

   private request<
      Command extends WorkerCommand,
      Type extends ResponseFor<Command>['type'],
      Result,
   >(
      worker: IWorkerLike,
      command: Command,
      payload: Omit<Extract<WorkerRequest, { type: Command }>, 'type' | 'requestId'>,
      expected: Type,
      read: (response: WorkerResponseOf<ResponseFor<Command>, Type>) => Result,
      { signal, transfer, onUpdate }: IWorkerRequestOptions<ResponseFor<Command>> = {},
   ): Promise<Result> {
      const requestId = `${Date.now()}-${++requestSequence}`;
      const message = { type: command, requestId, ...payload } as WorkerRequest;
      const [workerLabel, responseLabel] = requestLabels[command];

      return new Promise<Result>((resolve, rejectPromise) => {
         let settled = false;
         let timeout: ReturnType<typeof setTimeout> | undefined;
         const settle = (finish: () => void): void => {
            if (settled) return;
            settled = true;
            if (timeout !== undefined) clearTimeout(timeout);
            signal?.removeEventListener('abort', onAbort);
            worker.removeEventListener('message', onMessage);
            worker.removeEventListener('error', onError);
            worker.removeEventListener('messageerror', onMessageError);
            const operations = this.operations.get(worker);
            operations?.delete(cancel);
            if (operations?.size === 0) this.operations.delete(worker);
            if (command === 'preload' && this.warmupOperation?.worker === worker)
               this.warmupOperation = null;
            finish();
         };
         const cancel = (reason: unknown = createAbortError()) =>
            settle(() => rejectPromise(reason));
         const reject = (reason: unknown): void => {
            if (command === 'load' && this.worker === worker) this.terminateWorker(worker, reason);
            rejectPromise(reason);
         };
         const fail = (reason: unknown): void => settle(() => reject(reason));
         const onAbort = (): void => {
            if (settled) return;
            try {
               if (command === 'analyze') worker.postMessage({ type: 'cancelAnalysis', requestId });
            } finally {
               fail(createAbortError());
            }
         };
         const onTimeout = (): void => {
            if (settled) return;
            const error = createWorkerTimeoutError();
            settle(() => {
               if (command === 'analyze') this.terminateWorker(worker, error);
               reject(error);
            });
         };
         const onMessage = (event: Event): void => {
            const response = (event as MessageEvent<unknown>).data;
            if (
               settled ||
               !isMessageObject(response) ||
               !('requestId' in response) ||
               response.requestId !== requestId
            )
               return;
            try {
               if (!isResponseFor(response, command))
                  throw new Error(`Invalid ${responseLabel} response.`);
               const reply: ResponseFor<Command> = response;
               if (reply.type === 'error') {
                  if (command === 'analyze')
                     return settle(() => reject(createWorkerError(reply.error)));
                  throw createWorkerError(reply.error);
               }
               if (matchesResponseType<ResponseFor<Command>, Type>(reply, expected)) {
                  const result = read(reply);
                  settle(() => resolve(result));
               } else onUpdate?.(reply);
            } catch (error) {
               fail(error);
            }
         };
         const onError = (event: Event): void => {
            const error = createWorkerEventError(event, `${workerLabel} error`);
            settle(() => {
               this.terminateWorker(worker, error);
               reject(error);
            });
         };
         const onMessageError = (): void => {
            const subject = command === 'preload' ? 'response' : 'message';
            fail(new Error(`${workerLabel} ${subject} could not be decoded.`));
         };

         let operations = this.operations.get(worker);
         if (!operations) this.operations.set(worker, (operations = new Set()));
         operations.add(cancel);
         worker.addEventListener('message', onMessage);
         worker.addEventListener('error', onError);
         worker.addEventListener('messageerror', onMessageError);
         if (signal) {
            signal.addEventListener('abort', onAbort, { once: true });
            if (signal.aborted) return onAbort();
         }
         if (command !== 'information' && command !== 'preload')
            timeout = setTimeout(onTimeout, WORKER_REQUEST_TIMEOUT_MS);
         try {
            if (transfer) worker.postMessage(message, transfer);
            else worker.postMessage(message);
         } catch (error) {
            fail(error);
         }
      });
   }

   async warmup(): Promise<void> {
      const worker = this.ensureWorker();
      if (this.warmedWorker === worker) return;
      if (this.warmupOperation?.worker === worker) return this.warmupOperation.promise;

      const promise = this.request(worker, 'preload', {}, 'preloaded', () => {
         this.warmedWorker = worker;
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
      let audioReceived = false;
      return this.request(
         worker,
         'load',
         { loadId, archive, options },
         'prepared',
         (response) => response.data,
         {
            signal,
            transfer: [archive],
            onUpdate: (response) => {
               if (response.type === 'progress') return callbacks.onProgress?.(response);
               if (response.type === 'audio') {
                  if (audioReceived) throw new Error('Received multiple audio responses.');
                  audioReceived = true;
                  callbacks.onAudio?.(response.audio);
                  return;
               }
               throw new Error('Unexpected worker response.');
            },
         },
      );
   }

   information(request: IInformationRequest, signal: AbortSignal): Promise<IInformationData> {
      const worker = this.worker;
      if (!worker) return Promise.reject(new Error('No loaded map worker is available.'));
      return this.request(
         worker,
         'information',
         request,
         'information',
         (response) => response.data,
         {
            signal,
         },
      );
   }

   analyze(request: IAnalysisRequest, signal: AbortSignal): Promise<IAnalysisSnapshot> {
      if (signal.aborted) return Promise.reject(createAbortError());
      const worker = this.worker;
      if (!worker) return Promise.reject(new Error('No loaded map worker is available.'));
      return this.request(
         worker,
         'analyze',
         {
            parameters: request.parameters,
            scope: request.scope,
            selection: request.selection,
            run: request.run,
            audioDuration: request.audioDuration,
            load: request.load,
            facts: request.facts,
            batchSize: request.batchSize,
            progressMode: request.onProgress ? request.progressMode : 'none',
            locationTransport: PACKED_LOCATION_TRANSPORT,
         },
         'complete',
         readAnalysisSnapshot,
         {
            signal,
            onUpdate: (response) => {
               if (response.type === 'progress') request.onProgress?.(response.progress);
            },
         },
      );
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
      return this.request(
         worker,
         'gameplaySnapshot',
         request,
         'gameplaySnapshot',
         (response) => response.snapshot,
         { signal },
      );
   }

   /**
    * Compares gameplay in the loaded baseline with a loaded selection or supplied snapshot.
    * Aborting stops awaiting the response without terminating the retained map worker.
    */
   compareGameplay(request: IGameplayDiffRequest, signal: AbortSignal): Promise<IGameplayDiff> {
      if (signal.aborted) return Promise.reject(createAbortError());
      const worker = this.worker;
      if (!worker) return Promise.reject(new Error('No loaded map worker is available.'));
      return this.request(
         worker,
         'compareGameplay',
         request,
         'gameplayDiff',
         (response) => response.diff,
         { signal },
      );
   }
}
