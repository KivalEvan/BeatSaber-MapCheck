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

const DEFAULT_BATCH_SIZE = 64;
const DEFAULT_BATCH_DURATION_MS = 32;

export interface IAnalysisRequest {
   readonly contexts: readonly CheckContext[];
   readonly parameters: ICheckParameterSnapshot;
   readonly scope: IAnalysisSnapshot['scope'];
   readonly signal: AbortSignal;
   readonly onProgress?: (progress: IAnalysisProgress) => void;
   readonly batchSize?: number;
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
   readonly context: CheckContext;
   readonly contextIndex: number;
   readonly params: ICheckParameterSnapshot[string];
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
   contexts: readonly CheckContext[],
   parameters: ICheckParameterSnapshot,
   registry: IAnalysisRegistry,
): IPlannedCheck[] {
   const planned: IPlannedCheck[] = [];
   for (const [contextIndex, context] of contexts.entries()) {
      for (const check of registry.checks) {
         const params = parameters[check.id];
         if (!params?.enabled) continue;
         if (context.target !== check.target) continue;
         planned.push({ check, context, contextIndex, params });
      }
   }
   return planned;
}

function serializeFailure(error: unknown, planned: IPlannedCheck): IAnalysisFailure {
   if (error instanceof Error) {
      return {
         checkId: planned.check.id,
         contextIndex: planned.contextIndex,
         target: planned.context.target,
         name: error.name,
         message: error.message,
      };
   }
   return {
      checkId: planned.check.id,
      contextIndex: planned.contextIndex,
      target: planned.context.target,
      name: 'Error',
      message: String(error),
   };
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

function cloneAndFreezeLocation(location: ILocationRef): ILocationRef {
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
   };
   if (location.seconds !== undefined) clone.seconds = location.seconds;
   if (location.bookmark !== undefined) clone.bookmark = location.bookmark;
   return Object.freeze(clone);
}

function cloneAndFreezeLocations(locations: readonly ILocationRef[]): readonly ILocationRef[] {
   return Object.freeze(locations.map(cloneAndFreezeLocation));
}

function cloneAndFreezeGroupLocation(location: IGroupLocationRef): IGroupLocationRef {
   return Object.freeze({
      group: cloneAndFreezeLocation(location.group),
      groupId: location.groupId,
      boxIndex: location.boxIndex,
      item: cloneAndFreezeLocation(location.item),
   });
}

function cloneAndFreezeGroupLocations(
   locations: readonly IGroupLocationRef[],
): readonly IGroupLocationRef[] {
   return Object.freeze(locations.map(cloneAndFreezeGroupLocation));
}

function cloneAndFreezeResult(result: ICheckResult): ICheckResult {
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
   if (result.locations !== undefined) clone.locations = cloneAndFreezeLocations(result.locations);
   if (result.groupLocations !== undefined)
      clone.groupLocations = cloneAndFreezeGroupLocations(result.groupLocations);
   return Object.freeze(clone);
}

function cloneAndFreezeResults(results: readonly ICheckResult[]): readonly ICheckResult[] {
   return Object.freeze(results.map(cloneAndFreezeResult));
}

function cloneAndFreezeDifficulty(
   difficulty: IDifficultyAnalysisSnapshot,
): IDifficultyAnalysisSnapshot {
   return Object.freeze({
      characteristic: difficulty.characteristic,
      difficulty: difficulty.difficulty,
      results: cloneAndFreezeResults(difficulty.results),
   });
}

function cloneAndFreezeDifficulties(
   difficulties: readonly IDifficultyAnalysisSnapshot[],
): readonly IDifficultyAnalysisSnapshot[] {
   return Object.freeze(difficulties.map(cloneAndFreezeDifficulty));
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

function freezeSnapshot(snapshot: IAnalysisSnapshot): IAnalysisSnapshot {
   return Object.freeze({
      loadId: snapshot.loadId,
      runId: snapshot.runId,
      scope: snapshot.scope,
      general: cloneAndFreezeResults(snapshot.general),
      difficulties: cloneAndFreezeDifficulties(snapshot.difficulties),
      failures: cloneAndFreezeFailures(snapshot.failures),
   });
}

export async function analyzeChecks(
   request: IAnalysisRequest,
   registry: IAnalysisRegistry,
): Promise<IAnalysisSnapshot> {
   throwIfAborted(request.signal);
   validateContexts(request);

   const planned = planChecks(request.contexts, request.parameters, registry);
   const resultsByContext = request.contexts.map(() => [] as ICheckResult[]);
   const failures: IAnalysisFailure[] = [];
   const difficultyOutcomes = new Map<IAnalysisCheck, WeakMap<object, ICheckOutcome>>();
   const batchSize = request.batchSize ?? DEFAULT_BATCH_SIZE;
   if (!Number.isInteger(batchSize) || batchSize < 1)
      throw new Error('Batch size must be a positive integer.');

   let batchStarted = performance.now();
   for (let index = 0; index < planned.length; index++) {
      throwIfAborted(request.signal);
      const current = planned[index];
      let status: IAnalysisProgress['status'] = 'completed';
      let outcome: ICheckOutcome | undefined;
      let outcomeCache: WeakMap<object, ICheckOutcome> | undefined;
      let difficultyData: object | undefined;
      if (current.context.target === 'difficulty') {
         difficultyData = current.context.beatmap.data;
         outcomeCache = difficultyOutcomes.get(current.check);
         if (!outcomeCache) {
            outcomeCache = new WeakMap<object, ICheckOutcome>();
            difficultyOutcomes.set(current.check, outcomeCache);
         }
         outcome = outcomeCache.get(difficultyData);
      }
      const hasCachedOutcome = outcome !== undefined;
      if (!outcome) {
         try {
            const results = await current.check.executor.run(
               current.context,
               current.params,
               request.signal,
            );
            throwIfAborted(request.signal);
            resultsByContext[current.contextIndex].push(...results);
            outcome = { status: 'completed', results };
         } catch (error) {
            if (isAbortError(error)) throw error;
            throwIfAborted(request.signal);
            const failure = serializeFailure(error, current);
            outcome = { status: 'failed', name: failure.name, message: failure.message };
         }
         if (outcomeCache && difficultyData) outcomeCache.set(difficultyData, outcome);
      }
      throwIfAborted(request.signal);
      if (outcome.status === 'completed') {
         if (hasCachedOutcome) resultsByContext[current.contextIndex].push(...outcome.results);
      } else {
         failures.push({
            checkId: current.check.id,
            contextIndex: current.contextIndex,
            target: current.context.target,
            name: outcome.name,
            message: outcome.message,
         });
         status = 'failed';
      }

      request.onProgress?.({
         loadId: current.context.run.loadId,
         runId: current.context.run.runId,
         scope: request.scope,
         completed: index + 1,
         total: planned.length,
         checkId: current.check.id,
         contextIndex: current.contextIndex,
         target: current.context.target,
         status,
      });

      if (
         ((index + 1) % batchSize === 0 ||
            performance.now() - batchStarted >= DEFAULT_BATCH_DURATION_MS) &&
         index + 1 < planned.length
      ) {
         await yieldToEventLoop();
         throwIfAborted(request.signal);
         batchStarted = performance.now();
      }
   }

   const general: ICheckResult[] = [];
   const difficulties: IDifficultyAnalysisSnapshot[] = [];
   for (const [index, context] of request.contexts.entries()) {
      if (context.target === 'general') general.push(...resultsByContext[index]);
      else difficulties.push(difficultySnapshot(context, resultsByContext[index]));
   }

   const run = request.contexts[0].run;
   return freezeSnapshot({
      loadId: run.loadId,
      runId: run.runId,
      scope: request.scope,
      general,
      difficulties,
      failures,
   });
}
