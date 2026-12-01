import type { IBeatmapContainer } from '../beatmap/container.ts';
import type { IAnalysisCheck, IAnalysisRegistry } from '../checks/analysisService.ts';
import type { ICheckResult, IJsonObject, JsonValue } from '../types/checks/contracts.ts';

// Reuse across requests with the same prepared chart, parameters and any required duration.
const reusableChecks = new Set([
   'colorCheck',
   'improperArc',
   'invalidEventBox',
   'invalidObject',
   'outsidePlayable',
   'parallelNotes',
   'parity',
   'stackedNote',
   'unlitBomb',
]);
const MAX_ENTRY_ITEMS = 4_096;
const MAX_MAP_ITEMS = 16_384;

type ParameterEntries = readonly [string, JsonValue][];

interface CachedCheck {
   readonly parameters: ParameterEntries;
   readonly audioDuration: number | null | undefined;
   readonly results: ICheckResult[];
   readonly items: number;
}

function flatParameters(params: IJsonObject): ParameterEntries | undefined {
   const prototype = Object.getPrototypeOf(params);
   if (prototype !== Object.prototype && prototype !== null) return;
   const entries = Object.entries(params);
   // Settings for the cached checks are small scalars. Leave other wire inputs to the executor.
   if (
      entries.length <= 16 &&
      entries.every(
         ([key, value]) =>
            key.length <= 64 &&
            (value === null ||
               typeof value === 'number' ||
               typeof value === 'boolean' ||
               (typeof value === 'string' && value.length <= 128)),
      )
   )
      return entries;
   return undefined;
}

function sameParameters(left: ParameterEntries, right: ParameterEntries): boolean {
   return (
      left.length === right.length &&
      left.every(
         ([key, value], index) => key === right[index][0] && Object.is(value, right[index][1]),
      )
   );
}

function resultItems(results: readonly ICheckResult[]): number {
   return results.reduce(
      (count, result) =>
         count +
         result.message.length +
         (result.numbers?.length ?? 0) +
         (result.locations?.length ?? 0) +
         2 * (result.groupLocations?.length ?? 0),
      results.length,
   );
}

/** One registry per loaded map. The analysis service copies the retained raw results each run. */
export function cachePreparedCheckResults(registry: IAnalysisRegistry): IAnalysisRegistry {
   let retainedItems = 0;
   const checks = registry.checks.map((check): IAnalysisCheck => {
      if (check.target !== 'difficulty' || !reusableChecks.has(check.id)) return check;
      const usesAudioDuration = check.id === 'outsidePlayable';
      const cache = new WeakMap<IBeatmapContainer, CachedCheck>();
      return {
         ...check,
         executor: {
            id: check.id,
            async run(context, params, signal) {
               if (context.target !== 'difficulty' || signal.aborted)
                  return check.executor.run(context, params, signal);
               const parameters = flatParameters(params);
               const audioDuration = usesAudioDuration ? context.audioDuration : undefined;
               if (
                  !parameters ||
                  (usesAudioDuration && audioDuration !== null && typeof audioDuration !== 'number')
               )
                  return check.executor.run(context, params, signal);
               const previous = cache.get(context.beatmap);
               if (
                  previous &&
                  Object.is(previous.audioDuration, audioDuration) &&
                  sameParameters(previous.parameters, parameters)
               )
                  return previous.results;

               const results = await check.executor.run(context, params, signal);
               if (signal.aborted) return results;
               const items = 1 + parameters.length + resultItems(results);
               // Another request may have published for this chart during the await.
               const replaced = cache.get(context.beatmap)?.items ?? 0;
               const nextTotal = retainedItems - replaced + items;
               if (items <= MAX_ENTRY_ITEMS && nextTotal <= MAX_MAP_ITEMS) {
                  cache.set(context.beatmap, { parameters, audioDuration, results, items });
                  retainedItems = nextTotal;
               }
               return results;
            },
         },
      };
   });
   return { checks, byId: new Map(checks.map((check) => [check.id, check])) };
}
