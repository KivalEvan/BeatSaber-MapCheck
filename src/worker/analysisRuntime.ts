import type { PackTimedLocations } from '../checks/analysisService.ts';
import type { IBeatmapContainer } from '../beatmap/container.ts';
import type { IPreparedMap } from '../beatmap/loading/prepare.ts';
import type { IAnalysisWorkerRequest } from './analysisProtocol.ts';
import type {
   CheckContext,
   IAnalysisProgress,
   IAnalysisSnapshot,
} from '../types/checks/contracts.ts';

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
   if (request.scope === 'general') return [{ ...shared, target: 'general', beatmap: null }];
   if (request.scope === 'all') return prepared.beatmaps.map(difficultyContext);
   return [
      { ...shared, target: 'general', beatmap: null },
      ...prepared.beatmaps.map(difficultyContext),
   ];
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
      workerCheckRegistry,
   );
}
