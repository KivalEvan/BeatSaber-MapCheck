import type { ILoadedMap } from '../core/load/contracts.ts';
import type { IAnalysisSnapshot } from '../types/checks/contracts.ts';
import { sameSelection } from './selection.ts';
import type {
   AnalysisRun,
   IAnalysisAvailability,
   IAnalysisRunReady,
   ISelectionState,
} from './state.ts';

type AnalysisScope = 'initial' | 'selected' | 'general';

export function retainedAnalysis(run: AnalysisRun): IAnalysisRunReady | null {
   if (run.kind === 'ready') return run;
   return run.kind === 'running' ? run.previous : null;
}

function difficultyKey(characteristic: string, difficulty: string): string {
   return JSON.stringify([characteristic, difficulty]);
}

/** Canonical snapshots reserve context zero for general checks. */
export function difficultyContextIndex(map: ILoadedMap, selection: ISelectionState): number | null {
   const index = map.metadata.beatmaps.findIndex(({ info }) => sameSelection(info, selection));
   return index < 0 ? null : index + 1;
}

function mergeAvailability(
   previous: IAnalysisAvailability | undefined,
   scope: AnalysisScope,
   map: ILoadedMap,
   selectedIndex: number | null,
): IAnalysisAvailability {
   if (scope === 'initial') {
      return {
         general: true,
         difficulties: new Set(
            map.metadata.beatmaps.map(({ info }) =>
               difficultyKey(info.characteristic, info.difficulty),
            ),
         ),
      };
   }
   if (scope === 'general')
      return { general: true, difficulties: previous?.difficulties ?? new Set() };
   const difficulties = new Set(previous?.difficulties);
   if (selectedIndex !== null) {
      const { info } = map.metadata.beatmaps[selectedIndex - 1];
      difficulties.add(difficultyKey(info.characteristic, info.difficulty));
   }
   return {
      general: previous?.general ?? false,
      difficulties,
   };
}

function mergeAnalysisSnapshot(
   previous: IAnalysisSnapshot | undefined,
   replacement: IAnalysisSnapshot,
   scope: AnalysisScope,
   selected: ISelectionState,
   selectedIndex: number | null,
): IAnalysisSnapshot {
   const replacementFailures = replacement.failures.map((failure) => {
      if (failure.target === 'general') return failure;
      return {
         ...failure,
         contextIndex:
            replacement.scope === 'selected' && selectedIndex !== null
               ? selectedIndex
               : failure.contextIndex,
      };
   });
   if (scope === 'initial' || !previous)
      return Object.freeze({ ...replacement, failures: Object.freeze(replacementFailures) });
   const selectedReplacement = replacement.difficulties[0];
   const difficulties =
      scope === 'general'
         ? previous.difficulties
         : previous.difficulties.map((difficulty) =>
              sameSelection(difficulty, selected)
                 ? (selectedReplacement ?? difficulty)
                 : difficulty,
           );
   const appendReplacement =
      scope === 'selected' &&
      selectedReplacement !== undefined &&
      !difficulties.some((difficulty) => sameSelection(difficulty, selected));
   const failures = previous.failures.filter((failure) =>
      scope === 'general'
         ? failure.target !== 'general'
         : failure.target !== 'difficulty' || failure.contextIndex !== selectedIndex,
   );
   return Object.freeze({
      loadId: replacement.loadId,
      runId: replacement.runId,
      scope: replacement.scope,
      general: Object.freeze(
         scope === 'general' ? [...replacement.general] : [...previous.general],
      ),
      difficulties: Object.freeze(
         appendReplacement ? [...difficulties, selectedReplacement] : [...difficulties],
      ),
      failures: Object.freeze([...failures, ...replacementFailures]),
   });
}

/** Publishes a scoped result and its availability together. */
export function mergeAnalysis(
   previous: IAnalysisRunReady | null,
   replacement: IAnalysisSnapshot,
   scope: AnalysisScope,
   map: ILoadedMap,
   selected: ISelectionState,
): Pick<IAnalysisRunReady, 'results' | 'availability'> {
   const selectedIndex = difficultyContextIndex(map, selected);
   return {
      results: mergeAnalysisSnapshot(
         previous?.results,
         replacement,
         scope,
         selected,
         selectedIndex,
      ),
      availability: mergeAvailability(previous?.availability, scope, map, selectedIndex),
   };
}
