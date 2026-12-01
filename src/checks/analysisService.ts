import { indexTimingForBatch } from '../beatmap/timingIndex.ts';
import type {
   IAnalysisFailure,
   IAnalysisProgress,
   IAnalysisSnapshot,
   CheckContext,
   ICheckParameterSnapshot,
   ICheckResult,
   IDifficultyAnalysisSnapshot,
   IGroupLocationRef,
   ILocationRef,
   ICheckExecutor,
   IJsonObject,
} from '../types/checks/contracts';

const DEFAULT_BATCH_DURATION_MS = 32;

export type PackTimedLocations = (
   ordinal: number,
   locations: readonly ILocationRef[],
   timing: ILocationTiming,
) => boolean;

export interface IAnalysisRequest {
   readonly contexts: readonly CheckContext[];
   readonly parameters: ICheckParameterSnapshot;
   readonly scope: IAnalysisSnapshot['scope'];
   readonly signal: AbortSignal;
   readonly onProgress?: (progress: IAnalysisProgress) => void;
   readonly batchSize?: number;
   /** Writes display times during the worker's result copy. */
   readonly includeLocationTimes?: boolean;
   /** Replaces eligible difficulty location rows with an empty transport placeholder. */
   readonly packTimedLocations?: PackTimedLocations;
}

export interface IAnalysisCheck {
   readonly id: string;
   readonly target: CheckContext['target'];
   readonly executor: ICheckExecutor<IJsonObject>;
}

export interface IAnalysisRegistry {
   readonly checks: readonly IAnalysisCheck[];
   readonly byId: ReadonlyMap<string, IAnalysisCheck>;
}

interface IPlannedCheck {
   readonly check: IAnalysisCheck;
   readonly params: ICheckParameterSnapshot[string];
}

interface IPlannedContext {
   readonly context: CheckContext;
   readonly checks: readonly IPlannedCheck[];
   readonly results: ICheckResult[];
}

type ICheckOutcome =
   | { readonly status: 'completed'; readonly results: readonly ICheckResult[] }
   | { readonly status: 'failed'; readonly name: string; readonly message: string };

function createAbortError(): Error {
   const error = new Error('The operation was aborted.');
   error.name = 'AbortError';
   return error;
}

function throwIfAborted(signal: AbortSignal): void {
   if (signal.aborted) throw createAbortError();
}

function yieldToEventLoop(): Promise<void> {
   return new Promise((resolve) => setTimeout(resolve, 0));
}

function validateContexts(request: IAnalysisRequest): void {
   if (!request.contexts.length) throw new Error('Analysis requires at least one check context.');
   const firstRun = request.contexts[0].run;
   let generalCount = 0;
   const difficultyEntries = new Set<CheckContext['allDifficulties'][number]>();
   let sharedDifficulties: CheckContext['allDifficulties'] | undefined;
   let loadedDifficulties: ReadonlySet<CheckContext['allDifficulties'][number]> | undefined;
   for (const context of request.contexts) {
      if (
         context.run.loadId !== firstRun.loadId ||
         context.run.runId !== firstRun.runId ||
         context.run.scope !== request.scope
      ) {
         throw new Error(
            'Analysis contexts must share the requested load, run, and scope metadata.',
         );
      }
      const difficulties = context.allDifficulties;
      // The worker shares one loaded list across all contexts for a request.
      if (difficulties !== sharedDifficulties || !loadedDifficulties) {
         const entries = new Set(difficulties);
         if (entries.size !== difficulties.length)
            throw new Error('Analysis contexts must not contain duplicate loaded difficulties.');
         if (!loadedDifficulties) {
            sharedDifficulties = difficulties;
            loadedDifficulties = entries;
         } else if (
            loadedDifficulties.size !== entries.size ||
            [...loadedDifficulties].some((difficulty) => !entries.has(difficulty))
         ) {
            throw new Error('Analysis contexts must use the same loaded difficulty set.');
         }
      }

      if (context.target === 'general') {
         generalCount++;
         if (generalCount > 1)
            throw new Error('Analysis contexts must not contain duplicate general contexts.');
         continue;
      }
      if (difficultyEntries.has(context.beatmap))
         throw new Error('Analysis contexts must not contain duplicate difficulties.');

      difficultyEntries.add(context.beatmap);
      if (!loadedDifficulties.has(context.beatmap))
         throw new Error('A difficulty context must include its beatmap in allDifficulties.');
   }

   switch (request.scope) {
      case 'general':
         if (generalCount !== 1 || difficultyEntries.size !== 0)
            throw new Error('General analysis requires exactly one general context.');
         return;
      case 'selected':
         if (generalCount !== 0 || difficultyEntries.size !== 1)
            throw new Error('Selected analysis requires exactly one difficulty context.');
         return;
      case 'all':
         if (generalCount !== 0 || difficultyEntries.size === 0)
            throw new Error('All analysis requires one or more unique difficulty contexts.');
         if (!loadedDifficulties || difficultyEntries.size !== loadedDifficulties.size) {
            throw new Error('All analysis requires every loaded difficulty context.');
         }
         return;
      case 'initial':
         if (
            generalCount !== 1 ||
            difficultyEntries.size === 0 ||
            !loadedDifficulties ||
            difficultyEntries.size !== loadedDifficulties.size
         )
            throw new Error(
               'Initial analysis requires one general context and every loaded difficulty context.',
            );
         return;
      default:
         throw new Error('Analysis scope is invalid.');
   }
}

function isAbortError(error: unknown): boolean {
   return (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      (error as { readonly name?: unknown }).name === 'AbortError'
   );
}

function planChecks(
   { contexts, parameters, scope }: IAnalysisRequest,
   registry: IAnalysisRegistry,
): IPlannedContext[] {
   const checksByTarget: Record<CheckContext['target'], IPlannedCheck[]> = {
      general: [],
      difficulty: [],
   };
   const target = scope === 'general' ? 'general' : 'difficulty';
   for (const check of registry.checks) {
      if (scope !== 'initial' && check.target !== target) continue;
      const params = parameters[check.id];
      if (params?.enabled) checksByTarget[check.target].push({ check, params });
   }
   return contexts.map((context) => ({
      context,
      checks: checksByTarget[context.target],
      results: [],
   }));
}

function describeFailure(error: unknown): Pick<IAnalysisFailure, 'name' | 'message'> {
   return error instanceof Error
      ? { name: error.name, message: error.message }
      : { name: 'Error', message: String(error) };
}

function difficultySnapshot(context: CheckContext, results: ICheckResult[]) {
   if (context.target !== 'difficulty') throw new Error('Expected a difficulty check context.');
   return {
      characteristic: context.beatmap.info.characteristic,
      difficulty: context.beatmap.info.difficulty,
      results,
   };
}

type IAnalysisRichTextPart = ICheckResult['message'][number];
type ILocationTiming = CheckContext['allDifficulties'][number]['timeProcessor'];

function cloneAndFreezeRichTextGraph(value: object, seen: Map<object, object | null>): object {
   const cached = seen.get(value);
   if (cached) return cached;

   const topLevel = cached === null;
   const clone: object = topLevel
      ? { ...(value as Record<PropertyKey, unknown>) }
      : Array.isArray(value)
        ? new Array(value.length)
        : Object.create(Object.getPrototypeOf(value));
   seen.set(value, clone);

   const source = topLevel ? clone : value;
   const array = !topLevel && Array.isArray(clone);
   for (const key of Reflect.ownKeys(source)) {
      if (array && key === 'length') continue;
      const value = Reflect.get(source, key);
      const copied =
         typeof value === 'object' && value !== null
            ? cloneAndFreezeRichTextGraph(value, seen)
            : value;
      if (topLevel) {
         // Object spread already owns enumerable, writable data properties.
         if (copied !== value) Reflect.set(clone, key, copied);
      } else {
         Object.defineProperty(clone, key, {
            value: copied,
            enumerable: Object.prototype.propertyIsEnumerable.call(source, key),
            writable: true,
            configurable: true,
         });
      }
   }
   return Object.freeze(clone);
}

function cloneAndFreezeRichText(message: ICheckResult['message']): ICheckResult['message'] {
   const seen = new Map<object, object | null>();
   for (const part of message) seen.set(part, null);
   return Object.freeze(
      message.map((part) => cloneAndFreezeRichTextGraph(part, seen) as IAnalysisRichTextPart),
   );
}

function cloneAndFreezeLocation(location: ILocationRef, timing?: ILocationTiming): ILocationRef {
   const { source, index, beat } = location;
   const hasSeconds = location.seconds !== undefined;
   const seconds = hasSeconds ? location.seconds : undefined;
   const hasBookmark = location.bookmark !== undefined;
   const bookmark = hasBookmark ? location.bookmark : undefined;
   if (timing && !hasSeconds && !hasBookmark) {
      return Object.freeze({
         source,
         index,
         beat,
         adjustedBeat: timing.adjustTime(beat),
         seconds: timing.toRealTime(beat),
      });
   }

   const clone = { source, index, beat } as {
      source: string;
      index: number;
      beat: number;
      seconds?: number;
      bookmark?: boolean;
      adjustedBeat?: number;
   };
   if (hasSeconds) clone.seconds = seconds;
   if (hasBookmark) clone.bookmark = bookmark;
   if (timing) {
      clone.adjustedBeat = timing.adjustTime(clone.beat);
      clone.seconds ??= timing.toRealTime(clone.beat);
   }
   return Object.freeze(clone);
}

function cloneAndFreezeGroupLocation(
   location: IGroupLocationRef,
   timing?: ILocationTiming,
): IGroupLocationRef {
   return Object.freeze({
      group: cloneAndFreezeLocation(location.group, timing),
      groupId: location.groupId,
      boxIndex: location.boxIndex,
      item: cloneAndFreezeLocation(location.item, timing),
   });
}

function cloneAndFreezeResult(
   result: ICheckResult,
   timing?: ILocationTiming,
   packTimedLocations?: PackTimedLocations,
   ordinal = 0,
): ICheckResult {
   const clone = {
      id: result.id,
      checkId: result.checkId,
      code: result.code,
   } as {
      id: string;
      checkId: string;
      code: string;
      severity?: ICheckResult['severity'];
      message: ICheckResult['message'];
      numbers?: readonly number[];
      locations?: readonly ILocationRef[];
      groupLocations?: readonly IGroupLocationRef[];
   };
   if (result.severity !== undefined) clone.severity = result.severity;
   clone.message = cloneAndFreezeRichText(result.message);
   if (result.numbers !== undefined) clone.numbers = Object.freeze([...result.numbers]);
   if (result.locations !== undefined)
      clone.locations = Object.freeze(
         timing && packTimedLocations?.(ordinal, result.locations, timing)
            ? []
            : result.locations.map((location) => cloneAndFreezeLocation(location, timing)),
      );
   if (result.groupLocations !== undefined)
      clone.groupLocations = Object.freeze(
         result.groupLocations.map((location) => cloneAndFreezeGroupLocation(location, timing)),
      );
   return Object.freeze(clone);
}

type CopyResult = (result: ICheckResult, timing?: ILocationTiming) => ICheckResult;

function cloneAndFreezeResults(
   results: ICheckResult[],
   copyResult: CopyResult,
   timing?: ILocationTiming,
): readonly ICheckResult[] {
   const stopIndexingTiming =
      timing &&
      results.some(({ locations, groupLocations }) => locations?.length || groupLocations?.length)
         ? indexTimingForBatch(timing)
         : undefined;
   try {
      // The request owns this array. Replace each entry with its isolated copy.
      for (let index = 0; index < results.length; index++)
         results[index] = copyResult(results[index], timing);
      return Object.freeze(results);
   } finally {
      stopIndexingTiming?.();
   }
}

function freezeDifficulties(
   difficulties: ReturnType<typeof difficultySnapshot>[],
   copyResult: CopyResult,
   timedBeatmaps?: CheckContext['allDifficulties'],
): readonly IDifficultyAnalysisSnapshot[] {
   const difficultyKey = (characteristic: string, difficulty: string) =>
      JSON.stringify([characteristic, difficulty]);
   const timings =
      timedBeatmaps &&
      new Map<string, ILocationTiming>(
         timedBeatmaps.map(({ info, timeProcessor }) => [
            difficultyKey(info.characteristic, info.difficulty),
            timeProcessor,
         ]),
      );
   for (const difficulty of difficulties) {
      cloneAndFreezeResults(
         difficulty.results,
         copyResult,
         timings?.get(difficultyKey(difficulty.characteristic, difficulty.difficulty)),
      );
      Object.freeze(difficulty);
   }
   return Object.freeze(difficulties);
}

export async function analyzeChecks(
   request: IAnalysisRequest,
   registry: IAnalysisRegistry,
): Promise<IAnalysisSnapshot> {
   throwIfAborted(request.signal);
   validateContexts(request);

   const planned = planChecks(request, registry);
   const total = planned.reduce((sum, { checks }) => sum + checks.length, 0);
   const failures: IAnalysisFailure[] = [];
   const difficultyOutcomes = new Map<IAnalysisCheck, WeakMap<object, ICheckOutcome>>();
   const batchSize = request.batchSize;
   if (batchSize !== undefined && (!Number.isInteger(batchSize) || batchSize < 1))
      throw new Error('Batch size must be a positive integer.');

   let batchStarted = performance.now();
   let completed = 0;
   for (const [contextIndex, { context, checks, results }] of planned.entries()) {
      for (const { check, params } of checks) {
         throwIfAborted(request.signal);
         let status: IAnalysisProgress['status'] = 'completed';
         let outcome: ICheckOutcome | undefined;
         let outcomeCache: WeakMap<object, ICheckOutcome> | undefined;
         let difficultyData: object | undefined;
         if (context.target === 'difficulty') {
            difficultyData = context.beatmap.data;
            outcomeCache = difficultyOutcomes.get(check);
            if (!outcomeCache) {
               outcomeCache = new WeakMap<object, ICheckOutcome>();
               difficultyOutcomes.set(check, outcomeCache);
            }
            outcome = outcomeCache.get(difficultyData);
         }
         const hasCachedOutcome = outcome !== undefined;
         if (!outcome) {
            try {
               const checkResults = await check.executor.run(context, params, request.signal);
               throwIfAborted(request.signal);
               results.push(...checkResults);
               outcome = { status: 'completed', results: checkResults };
            } catch (error) {
               if (isAbortError(error)) throw error;
               throwIfAborted(request.signal);
               outcome = { status: 'failed', ...describeFailure(error) };
            }
            if (outcomeCache && difficultyData) outcomeCache.set(difficultyData, outcome);
         }
         throwIfAborted(request.signal);
         if (outcome.status === 'completed') {
            if (hasCachedOutcome) results.push(...outcome.results);
         } else {
            failures.push({
               checkId: check.id,
               contextIndex,
               target: context.target,
               name: outcome.name,
               message: outcome.message,
            });
            status = 'failed';
         }

         completed++;
         request.onProgress?.({
            loadId: context.run.loadId,
            runId: context.run.runId,
            scope: request.scope,
            completed,
            total,
            checkId: check.id,
            contextIndex,
            target: context.target,
            status,
         });

         if (
            completed < total &&
            ((batchSize !== undefined && completed % batchSize === 0) ||
               performance.now() - batchStarted >= DEFAULT_BATCH_DURATION_MS)
         ) {
            await yieldToEventLoop();
            throwIfAborted(request.signal);
            batchStarted = performance.now();
         }
      }
   }

   const general: ICheckResult[] = [];
   const difficulties: ReturnType<typeof difficultySnapshot>[] = [];
   for (const [index, context] of request.contexts.entries()) {
      const { results } = planned[index];
      if (context.target === 'general') general.push(...results);
      else difficulties.push(difficultySnapshot(context, results));
   }

   const { loadId, runId } = request.contexts[0].run;
   const { scope } = request;
   const timedBeatmaps =
      request.includeLocationTimes && difficulties.length
         ? request.contexts[0].allDifficulties
         : undefined;
   const { packTimedLocations } = request;
   // The transport numbers general results first, then each difficulty in snapshot order.
   let ordinal = 0;
   const copyResult: CopyResult = packTimedLocations
      ? (result, timing) => cloneAndFreezeResult(result, timing, packTimedLocations, ordinal++)
      : cloneAndFreezeResult;
   const generalResults = cloneAndFreezeResults(general, copyResult);
   const difficultyResults = freezeDifficulties(difficulties, copyResult, timedBeatmaps);
   failures.forEach(Object.freeze);
   return Object.freeze({
      loadId,
      runId,
      scope,
      general: generalResults,
      difficulties: difficultyResults,
      failures: Object.freeze(failures),
   });
}
