import type { ILoadedMap } from '../core/load/contracts.ts';
import type { IAnalysisSnapshot } from '../types/checks/contracts.ts';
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
   const selected = map.metadata.beatmaps.find(
      (beatmap) =>
         beatmap.info.characteristic === selection.characteristic &&
         beatmap.info.difficulty === selection.difficulty,
   );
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

function canonicalizeFailures(
   snapshot: IAnalysisSnapshot,
   map: ILoadedMap,
   selection: ISelectionState,
): readonly IAnalysisSnapshot['failures'][number][] {
   const selectedIndex = map.metadata.beatmaps.findIndex(
      (beatmap) =>
         beatmap.info.characteristic === selection.characteristic &&
         beatmap.info.difficulty === selection.difficulty,
   );
   return snapshot.failures.map((failure) => {
      if (failure.target === 'general') return failure;
      return {
         ...failure,
         contextIndex:
            snapshot.scope === 'selected' && selectedIndex >= 0
               ? selectedIndex + 1
               : failure.contextIndex,
      };
   });
}

function canonicalizeReplacement(
   snapshot: IAnalysisSnapshot,
   map: ILoadedMap,
   selection: ISelectionState,
): IAnalysisSnapshot {
   return Object.freeze({
      ...snapshot,
      failures: Object.freeze(canonicalizeFailures(snapshot, map, selection)),
   });
}

export function mergeAnalysisSnapshot(
   previous: IAnalysisSnapshot | null,
   replacement: IAnalysisSnapshot,
   scope: AnalysisScope,
   map: ILoadedMap,
   selected: ISelectionState,
): IAnalysisSnapshot {
   const canonicalReplacement = canonicalizeReplacement(replacement, map, selected);
   if (scope === 'initial' || !previous) return canonicalReplacement;
   const isSelected = (characteristic: string, difficulty: string) =>
      characteristic === selected.characteristic && difficulty === selected.difficulty;
   const difficulties =
      scope === 'general'
         ? previous.difficulties
         : previous.difficulties.map((difficulty) =>
              isSelected(difficulty.characteristic, difficulty.difficulty)
                 ? (canonicalReplacement.difficulties[0] ?? difficulty)
                 : difficulty,
           );
   const selectedReplacement = canonicalReplacement.difficulties[0];
   const hasSelected = difficulties.some((difficulty) =>
      isSelected(difficulty.characteristic, difficulty.difficulty),
   );
   const completeDifficulties =
      scope === 'selected' && selectedReplacement && !hasSelected
         ? [...difficulties, selectedReplacement]
         : difficulties;
   const selectedFailureIndex =
      map.metadata.beatmaps.findIndex((beatmap) =>
         isSelected(beatmap.info.characteristic, beatmap.info.difficulty),
      ) + 1;
   const previousFailures = previous.failures;
   const replacementFailures = canonicalReplacement.failures;
   const failures =
      scope === 'general'
         ? [
              ...previousFailures.filter((failure) => failure.target !== 'general'),
              ...replacementFailures,
           ]
         : [
              ...previousFailures.filter(
                 (failure) =>
                    failure.target !== 'difficulty' ||
                    failure.contextIndex !== selectedFailureIndex,
              ),
              ...replacementFailures,
           ];
   const merged = Object.freeze({
      loadId: canonicalReplacement.loadId,
      runId: canonicalReplacement.runId,
      scope: canonicalReplacement.scope,
      general: Object.freeze(
         scope === 'general' ? [...canonicalReplacement.general] : [...previous.general],
      ),
      difficulties: Object.freeze([...completeDifficulties]),
      failures: Object.freeze(failures),
   });
   return merged;
}
