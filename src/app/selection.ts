import { encodeDifficultyKey } from '../utils.ts';
import type { ILoadedMap, LoadSession } from '../core/load/contracts.ts';
import { CHARACTERISTIC_ORDER } from './labels.ts';
import type { ISelectionState } from './state.ts';

export function fallbackSelection(
   info: ILoadedMap['metadata']['info'],
   requested: ISelectionState,
): ISelectionState {
   const orderedCharacteristics = info.difficulties.toSorted(
      (left, right) =>
         (CHARACTERISTIC_ORDER[left.characteristic] ?? Number.MAX_SAFE_INTEGER) -
         (CHARACTERISTIC_ORDER[right.characteristic] ?? Number.MAX_SAFE_INTEGER),
   );
   const characteristic = info.difficulties.some(
      (difficulty) => difficulty.characteristic === requested.characteristic,
   )
      ? requested.characteristic
      : (orderedCharacteristics[0]?.characteristic ?? null);
   const difficulties = info.difficulties.filter(
      (difficulty) => difficulty.characteristic === characteristic,
   );
   const difficulty = difficulties.some((entry) => entry.difficulty === requested.difficulty)
      ? requested.difficulty
      : (difficulties[0]?.difficulty ?? null);
   return { characteristic, difficulty };
}

export function sameSelection(left: ISelectionState, right: ISelectionState): boolean {
   return left.characteristic === right.characteristic && left.difficulty === right.difficulty;
}

export function difficultyKey(selected: ISelectionState): string | null {
   return selected.characteristic && selected.difficulty
      ? encodeDifficultyKey(selected.characteristic, selected.difficulty)
      : null;
}

export function selectedBeatmap(
   map: ILoadedMap,
   selected: ISelectionState,
): ILoadedMap['metadata']['beatmaps'][number] | undefined {
   return map.metadata.beatmaps.find(({ info }) => sameSelection(info, selected));
}

export function selectedBeatmapInSession(session: LoadSession, selection: ISelectionState) {
   return session.kind === 'ready' ? selectedBeatmap(session.map, selection) : undefined;
}
