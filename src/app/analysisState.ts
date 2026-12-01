import type { ILoadedMap } from '../core/load/contracts.ts';
import type { IAnalysisSnapshot } from '../types/checks/contracts.ts';
import { sameSelection } from './selection.ts';
import type { IAnalysisAvailability, ISelectionState } from './state.ts';

type AnalysisScope = 'initial' | 'selected' | 'general';

function difficultyKey(characteristic: string, difficulty: string): string {
   return JSON.stringify([characteristic, difficulty]);
}

export function availabilityFor(
   scope: AnalysisScope,
   map: ILoadedMap,
   selection: ISelectionState,
): IAnalysisAvailability {
   const selected = map.metadata.beatmaps.find(({ info }) => sameSelection(info, selection));
   const difficulties =
      scope === 'initial'
         ? map.metadata.beatmaps.map((beatmap) =>
              difficultyKey(beatmap.info.characteristic, beatmap.info.difficulty),
           )
         : scope === 'selected' && selected
           ? [difficultyKey(selected.info.characteristic, selected.info.difficulty)]
           : [];
   return {
      general: scope === 'initial' || scope === 'general',
      difficulties: new Set(difficulties),
   };
}

export function mergeAvailability(
   previous: IAnalysisAvailability | null,
   replacement: IAnalysisAvailability,
   scope: AnalysisScope,
): IAnalysisAvailability {
   if (scope === 'initial' || !previous) return replacement;
   return {
      general: scope === 'general' ? true : previous.general,
      difficulties:
         scope === 'selected'
            ? new Set([...previous.difficulties, ...replacement.difficulties])
            : previous.difficulties,
   };
}

export function mergeAnalysisSnapshot(
   previous: IAnalysisSnapshot | null,
   replacement: IAnalysisSnapshot,
   scope: AnalysisScope,
   map: ILoadedMap,
   selected: ISelectionState,
): IAnalysisSnapshot {
   const selectedFailureIndex =
      map.metadata.beatmaps.findIndex(({ info }) => sameSelection(info, selected)) + 1;
   const replacementFailures = replacement.failures.map((failure) => {
      if (failure.target === 'general') return failure;
      return {
         ...failure,
         contextIndex:
            replacement.scope === 'selected' && selectedFailureIndex !== 0
               ? selectedFailureIndex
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
         : failure.target !== 'difficulty' || failure.contextIndex !== selectedFailureIndex,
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
