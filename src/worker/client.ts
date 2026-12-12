import { createAbortError, isJsonValue, isNonNegativeInteger } from '../utils.ts';
import { BEATMAP_SCHEMA_ERROR, BeatmapSchemaError } from '../beatmap/loading/schemaError.ts';
import {
   type IMapWorkerRequest,
   type MapWorkerResponse,
   type IPreparedMapDto,
   type ISerializedWorkerError,
   PACKED_LOCATION_TRANSPORT,
   type AnalysisWorkerRequest,
   type AnalysisWorkerResponse,
   type IAnalysisWorkerRequest,
} from './protocol.ts';
import {
   GAMEPLAY_CHANGE_DETAIL_LIMIT,
   type IGameplayChange,
   type IGameplayTimeGroup,
   type IGameplayDiff,
   type IGameplayDiffRequest,
   type IGameplaySnapshot,
   type IGameplaySnapshotRequest,
} from '../types/gameplayDiff.ts';
import type { IMapPreparationOptions } from '../beatmap/loading/prepare.ts';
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

function hasGameplayFields(value: unknown): value is IWorkerMessageShape {
   return (
      isMessageObject(value) &&
      isNonNegativeInteger(value.index) &&
      Number.isFinite(value.beat) &&
      isMessageObject(value.fields) &&
      isJsonValue(value.fields)
   );
}

function isGameplayObject(value: unknown): boolean {
   return hasGameplayFields(value) && gameplayKinds.includes(String(value.kind));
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

function isChangeStatus(value: unknown): boolean {
   return value === 'added' || value === 'removed' || value === 'modified';
}

function isGameplayChange(change: unknown): change is IGameplayChange {
   return (
      isMessageObject(change) &&
      isChangeStatus(change.status) &&
      gameplayKinds.includes(String(change.kind)) &&
      Number.isFinite(change.beat) &&
      Array.isArray(change.changedFields) &&
      change.changedFields.every((field) => typeof field === 'string') &&
      (change.before === undefined || hasGameplayFields(change.before)) &&
      (change.after === undefined || hasGameplayFields(change.after))
   );
}

function isGameplayTimeGroup(group: unknown): group is IGameplayTimeGroup {
   return (
      isMessageObject(group) &&
      Number.isFinite(group.beat) &&
      isChangeStatus(group.status) &&
      isNonNegativeInteger(group.omittedChanges)
   );
}

function isGameplayDiff(value: unknown): value is IGameplayDiff {
   if (!isMessageObject(value)) return false;
   const { counts, groupCounts, beforeCount, afterCount, changes, timeGroups, omittedChanges } =
      value;
   if (
      !isGameplayCounts(counts) ||
      !isNonNegativeInteger(counts.unchanged) ||
      !isGameplayCounts(groupCounts) ||
      !isNonNegativeInteger(beforeCount) ||
      !isNonNegativeInteger(afterCount) ||
      !isNonNegativeInteger(omittedChanges) ||
      !Array.isArray(changes) ||
      changes.length > GAMEPLAY_CHANGE_DETAIL_LIMIT ||
      !Array.isArray(timeGroups) ||
      !changes.every(isGameplayChange) ||
      !timeGroups.every(isGameplayTimeGroup)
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
   for (const group of timeGroups) {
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

function isMapWorkerResponse(
   value: IWorkerMessageShape,
): value is IWorkerMessageShape & MapWorkerResponse {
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
            (value.data.audioInfo === null || isMessageObject(value.data.audioInfo)) &&
            (value.data.duration === null || typeof value.data.duration === 'number')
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

function isAnalysisWorkerResponse(
   value: IWorkerMessageShape,
): value is IWorkerMessageShape & AnalysisWorkerResponse {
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

function defaultWorkerFactory(): IWorkerLike {
   return new Worker(new URL('./map.worker.ts', import.meta.url), { type: 'module' });
}

type MapWorkerCommand = {
   [Request in IMapWorkerRequest as Request['type']]: Omit<Request, 'requestId'>;
}[IMapWorkerRequest['type']];
type WorkerCommand = MapWorkerCommand | Omit<IAnalysisWorkerRequest, 'requestId'>;
type WorkerResponse = MapWorkerResponse | AnalysisWorkerResponse;

type WorkerResponseOf<Response extends WorkerResponse, Type extends Response['type']> = Extract<
   Response,
   { type: Type }
>;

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
} as const satisfies Record<WorkerCommand['type'], readonly [worker: string, response: string]>;

interface IWorkerSession {
   readonly worker: IWorkerLike;
   readonly pending: Set<(reason: unknown) => void>;
   readonly detachError: () => void;
   loadId: string | null;
   warmup: Promise<void> | null;
}

interface IWorkerRequestOptions<Response extends WorkerResponse> {
   readonly signal?: AbortSignal;
   readonly transfer?: Transferable[];
   readonly onUpdate?: (response: Response) => void;
}

export class MapWorkerClient {
   private readonly lossListeners = new Set<(loadId: string, error: Error) => void>();
   private session: IWorkerSession | null = null;

   constructor(private readonly createWorker: MapWorkerFactory = defaultWorkerFactory) {}

   subscribeToWorkerLoss(listener: (loadId: string, error: Error) => void): () => void {
      this.lossListeners.add(listener);
      return () => this.lossListeners.delete(listener);
   }

   /** Terminates the current worker and rejects its pending requests with AbortError. */
   terminate(): void {
      if (this.session) this.terminateWorker(this.session, createAbortError());
   }

   private terminateWorker(session: IWorkerSession, reason: unknown): string | null {
      if (this.session !== session) return null;
      const loadId = session.loadId;
      this.session = null;
      session.detachError();
      session.worker.terminate();
      for (const cancel of session.pending) cancel(reason);
      return loadId;
   }

   private loseWorker(session: IWorkerSession, error: Error): void {
      const loadId = this.terminateWorker(session, error);
      if (loadId !== null) {
         for (const listener of this.lossListeners) listener(loadId, error);
      }
   }

   private ensureWorker(): IWorkerSession {
      if (this.session) return this.session;
      const worker = this.createWorker();
      const onError = (event: Event) =>
         this.loseWorker(session, createWorkerEventError(event, 'Map worker stopped.'));
      const session: IWorkerSession = {
         worker,
         pending: new Set(),
         detachError: () => worker.removeEventListener('error', onError),
         loadId: null,
         warmup: null,
      };
      worker.addEventListener('error', onError);
      this.session = session;
      return session;
   }

   private request<Response extends WorkerResponse, Type extends Response['type'], Result>(
      command: WorkerCommand,
      isResponse: (value: IWorkerMessageShape) => value is IWorkerMessageShape & Response,
      expected: Type,
      read: (response: WorkerResponseOf<Response, Type>) => Result,
      { signal, transfer, onUpdate }: IWorkerRequestOptions<Response>,
   ): Promise<Result> {
      if (signal?.aborted) return Promise.reject(createAbortError());
      const session = command.type === 'load' ? this.ensureWorker() : this.session;
      if (!session) return Promise.reject(new Error('No loaded map worker is available.'));

      if (command.type === 'load') {
         session.loadId = command.loadId;
         void this.warmup().catch(() => {});
      }
      const worker = session.worker;
      const requestId = `${Date.now()}-${++requestSequence}`;
      const [workerLabel, responseLabel] = requestLabels[command.type];

      return new Promise<Result>((resolve, reject) => {
         let settled = false;
         let timeout: ReturnType<typeof setTimeout> | undefined;
         const cleanup = (): boolean => {
            if (settled) return false;
            settled = true;
            session.pending.delete(cancel);
            clearTimeout(timeout);
            signal?.removeEventListener('abort', onAbort);
            worker.removeEventListener('message', onMessage);
            worker.removeEventListener('messageerror', onMessageError);
            return true;
         };
         const cancel = (reason: unknown): void => {
            if (cleanup()) reject(reason);
         };
         const fail = (reason: unknown): void => {
            if (!cleanup()) return;
            if (command.type === 'load' && session.loadId === command.loadId)
               this.terminateWorker(session, reason);
            reject(reason);
         };
         const onAbort = (): void => {
            if (settled) return;
            try {
               if (command.type === 'analyze')
                  worker.postMessage({ type: 'cancelAnalysis', requestId });
            } finally {
               fail(createAbortError());
            }
         };
         const onTimeout = (): void => {
            if (settled) return;
            const error = createWorkerTimeoutError();
            fail(error);
            if (command.type === 'analyze') this.loseWorker(session, error);
         };
         const onMessage = (event: Event): void => {
            const payload = (event as MessageEvent<unknown>).data;
            if (settled || !isMessageObject(payload) || payload.requestId !== requestId) return;
            try {
               if (!isResponse(payload)) throw new Error(`Invalid ${responseLabel} response.`);
               const response: Response = payload;
               if (response.type === 'error') throw createWorkerError(response.error);
               if (matchesResponseType<Response, Type>(response, expected)) {
                  const result = read(response);
                  if (cleanup()) resolve(result);
               } else {
                  onUpdate?.(response);
               }
            } catch (error) {
               fail(error);
            }
         };
         const onMessageError = (): void => {
            const subject = command.type === 'preload' ? 'response' : 'message';
            fail(new Error(`${workerLabel} ${subject} could not be decoded.`));
         };

         session.pending.add(cancel);
         worker.addEventListener('message', onMessage);
         worker.addEventListener('messageerror', onMessageError);
         if (signal) {
            signal.addEventListener('abort', onAbort, { once: true });
            if (signal.aborted) return onAbort();
         }
         timeout = setTimeout(onTimeout, WORKER_REQUEST_TIMEOUT_MS);
         try {
            worker.postMessage({ ...command, requestId }, transfer);
         } catch (error) {
            fail(error);
         }
      });
   }

   private requestMap<Type extends MapWorkerResponse['type'], Result>(
      command: MapWorkerCommand,
      expected: Type,
      read: (response: WorkerResponseOf<MapWorkerResponse, Type>) => Result,
      options: IWorkerRequestOptions<MapWorkerResponse> = {},
   ): Promise<Result> {
      return this.request(command, isMapWorkerResponse, expected, read, options);
   }

   async warmup(): Promise<void> {
      const session = this.ensureWorker();
      if (session.warmup) return session.warmup;

      const promise = this.requestMap({ type: 'preload' }, 'preloaded', () => undefined);
      session.warmup = promise;
      void promise.catch(() => {
         session.warmup = null;
      });
      return promise;
   }

   load(
      archive: ArrayBuffer,
      options: IMapPreparationOptions,
      signal: AbortSignal,
      loadId: string,
      callbacks: IMapWorkerCallbacks = {},
   ): Promise<IPreparedMapDto> {
      let audioReceived = false;
      return this.requestMap(
         { type: 'load', loadId, archive, options },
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
      return this.requestMap(
         { ...request, type: 'information' },
         'information',
         (response) => response.data,
         { signal },
      );
   }

   analyze(request: IAnalysisRequest, signal: AbortSignal): Promise<IAnalysisSnapshot> {
      return this.request(
         {
            type: 'analyze',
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
         isAnalysisWorkerResponse,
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
      return this.requestMap(
         { ...request, type: 'gameplaySnapshot' },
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
      return this.requestMap(
         { ...request, type: 'compareGameplay' },
         'gameplayDiff',
         (response) => response.diff,
         { signal },
      );
   }
}
