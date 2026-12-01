import type { IAnalysisRegistry, PackTimedLocations } from '../checks/analysisService.ts';
import { cachePreparedCheckResults } from './preparedCheckCache.ts';
import type { IBeatmapContainer } from '../beatmap/container.ts';
import type { IPreparedMap } from '../beatmap/loading/prepare.ts';
import type { IAnalysisWorkerRequest } from './analysisProtocol.ts';
import type {
   CheckContext,
   IGeneralCheckContext,
   IAnalysisProgress,
   IAnalysisSnapshot,
} from '../types/checks/contracts.ts';

const registries = new WeakMap<IPreparedMap, IAnalysisRegistry>();

type AnalysisRequest = Omit<IAnalysisWorkerRequest, 'type' | 'requestId'>;

let analysisModules: Promise<
   readonly [
      typeof import('../checks/analysisService.ts'),
      typeof import('../checks/workerRegistry.ts'),
   ]
> | null = null;

export function loadAnalysisModules() {
   analysisModules ??= Promise.all([
      import('../checks/analysisService.ts'),
      import('../checks/workerRegistry.ts'),
   ] as const);
   return analysisModules;
}

function analysisContexts(request: AnalysisRequest, prepared: IPreparedMap): CheckContext[] {
   const shared = {
      allDifficulties: prepared.beatmaps,
      info: prepared.info,
      audioDuration: request.audioDuration,
      mapDuration: prepared.duration,
      load: request.load,
      facts: request.facts,
      run: request.run,
   };
   const difficultyContext = (beatmap: IBeatmapContainer): CheckContext => ({
      ...shared,
      target: 'difficulty',
      beatmap,
      mapDuration: beatmap.playableRange?.last ?? null,
   });
   const selected = request.selection
      ? prepared.beatmaps.find(
           (beatmap) =>
              beatmap.info.characteristic === request.selection?.characteristic &&
              beatmap.info.difficulty === request.selection.difficulty,
        )
      : undefined;
   if (request.scope === 'selected') {
      if (!selected)
         throw new Error('Select a loaded characteristic and difficulty before analysing.');
      return [difficultyContext(selected)];
   }
   if (request.scope === 'all') return prepared.beatmaps.map(difficultyContext);
   const general: IGeneralCheckContext = {
      ...shared,
      target: 'general',
      beatmap: null,
      schemaIssues: prepared.schemaIssues,
   };
   return request.scope === 'general'
      ? [general]
      : [general, ...prepared.beatmaps.map(difficultyContext)];
}

export async function analyzePreparedMap(
   getPreparedMap: () => IPreparedMap,
   request: AnalysisRequest,
   signal: AbortSignal,
   onProgress?: (progress: IAnalysisProgress) => void,
   packTimedLocations?: PackTimedLocations,
): Promise<IAnalysisSnapshot> {
   const prepared = getPreparedMap();
   const [{ analyzeChecks }, { workerCheckRegistry }] = await loadAnalysisModules();
   let registry = registries.get(prepared);
   if (!registry) {
      registry = cachePreparedCheckResults(workerCheckRegistry);
      registries.set(prepared, registry);
   }
   return analyzeChecks(
      {
         contexts: analysisContexts(request, prepared),
         parameters: request.parameters,
         scope: request.scope,
         signal,
         batchSize: request.batchSize,
         onProgress,
         includeLocationTimes: true,
         packTimedLocations,
      },
      registry,
   );
}
