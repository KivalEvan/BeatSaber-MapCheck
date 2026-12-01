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

export interface IAnalysisRequest {
   readonly contexts: readonly CheckContext[];
   readonly parameters: ICheckParameterSnapshot;
   readonly scope: IAnalysisSnapshot['scope'];
   readonly signal: AbortSignal;
   readonly onProgress?: (progress: IAnalysisProgress) => void;
   readonly batchSize?: number;
   /** Writes display times during the worker's result copy. */
   readonly includeLocationTimes?: boolean;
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
      const loadedEntries = new Set(context.allDifficulties);
      if (loadedEntries.size !== context.allDifficulties.length) {
         throw new Error('Analysis contexts must not contain duplicate loaded difficulties.');
      }
      if (
         loadedDifficulties &&
         (loadedDifficulties.size !== loadedEntries.size ||
            [...loadedDifficulties].some(
               (loadedDifficulty) => !loadedEntries.has(loadedDifficulty),
            ))
      ) {
         throw new Error('Analysis contexts must use the same loaded difficulty set.');
      }
      loadedDifficulties = loadedEntries;

      if (context.target === 'general') {
         generalCount++;
         if (generalCount > 1)
            throw new Error('Analysis contexts must not contain duplicate general contexts.');
         continue;
      }
      if (difficultyEntries.has(context.beatmap))
         throw new Error('Analysis contexts must not contain duplicate difficulties.');

      difficultyEntries.add(context.beatmap);
      if (!loadedEntries.has(context.beatmap))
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
         if (
            !loadedDifficulties ||
            difficultyEntries.size !== loadedDifficulties.size ||
            [...difficultyEntries].some((difficulty) => !loadedDifficulties.has(difficulty))
         ) {
            throw new Error('All analysis requires every loaded difficulty context.');
         }
         return;
      case 'initial':
         if (
            generalCount !== 1 ||
            difficultyEntries.size === 0 ||
            !loadedDifficulties ||
            difficultyEntries.size !== loadedDifficulties.size ||
            [...difficultyEntries].some((difficulty) => !loadedDifficulties.has(difficulty))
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

function difficultySnapshot(
   context: CheckContext,
   results: readonly ICheckResult[],
): IDifficultyAnalysisSnapshot {
   if (context.target !== 'difficulty') throw new Error('Expected a difficulty check context.');
   return {
      characteristic: context.beatmap.info.characteristic,
      difficulty: context.beatmap.info.difficulty,
      results,
   };
}

type IAnalysisRichTextPart = ICheckResult['message'][number];
type ILocationTiming = CheckContext['allDifficulties'][number]['timeProcessor'];

function cloneAndFreezeRichTextGraph(
   value: object,
   seen: Map<object, object>,
   topLevelParts: ReadonlySet<object>,
): object {
   const cached = seen.get(value);
   if (cached) return cached;

   const topLevel = topLevelParts.has(value);
   const clone: object = topLevel
      ? { ...(value as Record<PropertyKey, unknown>) }
      : Array.isArray(value)
        ? new Array(value.length)
        : Object.create(Object.getPrototypeOf(value));
   seen.set(value, clone);

   const source = topLevel ? clone : value;
   for (const key of Reflect.ownKeys(source)) {
      if (!topLevel && Array.isArray(clone) && key === 'length') continue;
      Object.defineProperty(clone, key, {
         value: cloneAndFreezeRichTextValue(Reflect.get(source, key), seen, topLevelParts),
         enumerable: Object.prototype.propertyIsEnumerable.call(source, key),
         writable: true,
         configurable: true,
      });
   }
   return Object.freeze(clone);
}

function cloneAndFreezeRichTextValue(
   value: unknown,
   seen: Map<object, object>,
   topLevelParts: ReadonlySet<object>,
): unknown {
   if (typeof value !== 'object' || value === null) return value;
   return cloneAndFreezeRichTextGraph(value, seen, topLevelParts);
}

function cloneAndFreezeRichText(message: ICheckResult['message']): ICheckResult['message'] {
   const seen = new Map<object, object>();
   const topLevelParts = new Set<object>(message);
   return Object.freeze(
      message.map(
         (part) => cloneAndFreezeRichTextGraph(part, seen, topLevelParts) as IAnalysisRichTextPart,
      ),
   );
}

function cloneAndFreezeNumbers(numbers: readonly number[]): readonly number[] {
   return Object.freeze([...numbers]);
}

function cloneAndFreezeLocation(location: ILocationRef, timing?: ILocationTiming): ILocationRef {
   const clone = {
      source: location.source,
      index: location.index,
      beat: location.beat,
   } as {
      source: string;
      index: number;
      beat: number;
      seconds?: number;
      bookmark?: boolean;
      adjustedBeat?: number;
   };
   if (location.seconds !== undefined) clone.seconds = location.seconds;
   if (location.bookmark !== undefined) clone.bookmark = location.bookmark;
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

function cloneAndFreezeResult(result: ICheckResult, timing?: ILocationTiming): ICheckResult {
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
   if (result.numbers !== undefined) clone.numbers = cloneAndFreezeNumbers(result.numbers);
   if (result.locations !== undefined)
      clone.locations = Object.freeze(
         result.locations.map((location) => cloneAndFreezeLocation(location, timing)),
      );
   if (result.groupLocations !== undefined)
      clone.groupLocations = Object.freeze(
         result.groupLocations.map((location) => cloneAndFreezeGroupLocation(location, timing)),
      );
   return Object.freeze(clone);
}

function cloneAndFreezeResults(
   results: readonly ICheckResult[],
   timing?: ILocationTiming,
): readonly ICheckResult[] {
   const stopIndexingTiming =
      timing &&
      results.some(({ locations, groupLocations }) => locations?.length || groupLocations?.length)
         ? indexTimingForBatch(timing)
         : undefined;
   try {
      return Object.freeze(results.map((result) => cloneAndFreezeResult(result, timing)));
   } finally {
      stopIndexingTiming?.();
   }
}

function cloneAndFreezeDifficulties(
   difficulties: readonly IDifficultyAnalysisSnapshot[],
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
   return Object.freeze(
      difficulties.map(({ characteristic, difficulty, results }) =>
         Object.freeze({
            characteristic,
            difficulty,
            results: cloneAndFreezeResults(
               results,
               timings?.get(difficultyKey(characteristic, difficulty)),
            ),
         }),
      ),
   );
}

function cloneAndFreezeFailure(failure: IAnalysisFailure): IAnalysisFailure {
   return Object.freeze({
      checkId: failure.checkId,
      contextIndex: failure.contextIndex,
      target: failure.target,
      name: failure.name,
      message: failure.message,
   });
}

function cloneAndFreezeFailures(
   failures: readonly IAnalysisFailure[],
): readonly IAnalysisFailure[] {
   return Object.freeze(failures.map(cloneAndFreezeFailure));
}

function freezeSnapshot(
   snapshot: IAnalysisSnapshot,
   timedBeatmaps?: CheckContext['allDifficulties'],
): IAnalysisSnapshot {
   return Object.freeze({
      loadId: snapshot.loadId,
      runId: snapshot.runId,
      scope: snapshot.scope,
      general: cloneAndFreezeResults(snapshot.general),
      difficulties: cloneAndFreezeDifficulties(snapshot.difficulties, timedBeatmaps),
      failures: cloneAndFreezeFailures(snapshot.failures),
   });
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
   const difficulties: IDifficultyAnalysisSnapshot[] = [];
   for (const [index, context] of request.contexts.entries()) {
      const { results } = planned[index];
      if (context.target === 'general') general.push(...results);
      else difficulties.push(difficultySnapshot(context, results));
   }

   const run = request.contexts[0].run;
   return freezeSnapshot(
      {
         loadId: run.loadId,
         runId: run.runId,
         scope: request.scope,
         general,
         difficulties,
         failures,
      },
      request.includeLocationTimes && difficulties.length
         ? request.contexts[0].allDifficulties
         : undefined,
   );
}
