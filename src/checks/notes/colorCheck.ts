import { ColorArray, wrapper, deltaE00, round } from 'bsmap';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { type IObjectContainer, ObjectContainerType } from '../../beatmap/container.ts';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor } from './transitionalNoteResults';
import type { IColorCheckParams } from './checks.definition.ts';
import { isOneSaber } from './oneSaber.ts';

const SIMILAR_COLOR_THRESHOLD = 20;
const arrowColor: ColorArray = [1, 1, 1];
const deltaELevels = [
   [2.5, 'Indistinguishable'],
   [10, 'Perceptible'],
   [SIMILAR_COLOR_THRESHOLD, 'Similar'],
   [40, 'Different'],
   [100, 'Opposite'],
] as const;

function colorSimilarityLabel(deltaE: number): string {
   return deltaELevels.find(([threshold]) => deltaE <= threshold)?.[1] ?? 'Opposite';
}

function hasSaberColor(item: IObjectContainer) {
   return (
      item.type === ObjectContainerType.COLOR ||
      item.type === ObjectContainerType.ARC ||
      item.type === ObjectContainerType.CHAIN
   );
}

// Keep the last two misses per vector for repeated same- and opposite-saber comparisons.
type CachedColor = {
   readonly color: ColorArray;
   readonly key: string;
   previous: ColorArray | undefined;
   distance: number | undefined;
   other: ColorArray | undefined;
   otherDistance: number | undefined;
};

function createColorComparison() {
   const deltaECache = new Map<string, number>();
   const colors = new Map<ColorArray, CachedColor>();
   function cachedColor(color: ColorArray): CachedColor {
      let cached = colors.get(color);
      if (cached === undefined) {
         cached = {
            color,
            key: String(color),
            previous: undefined,
            distance: undefined,
            other: undefined,
            otherDistance: undefined,
         };
         colors.set(color, cached);
      }
      return cached;
   }
   function distance(sourceColor: CachedColor, compareToColor: ColorArray): number {
      let deltaE = sourceColor.previous === compareToColor ? sourceColor.distance : undefined;
      if (deltaE === undefined && sourceColor.other === compareToColor)
         deltaE = sourceColor.otherDistance;
      if (deltaE === undefined) {
         const key = `${sourceColor.key}|${cachedColor(compareToColor).key}`;
         deltaE = deltaECache.get(key);
         if (deltaE === undefined) {
            deltaE = deltaE00(sourceColor.color, compareToColor);
            deltaECache.set(key, deltaE);
         }
         sourceColor.other = sourceColor.previous;
         sourceColor.otherDistance = sourceColor.distance;
         sourceColor.previous = compareToColor;
         sourceColor.distance = deltaE;
      }
      return deltaE;
   }
   return { cachedColor, distance };
}

function chromaColorCheck({ beatmap }: ICheckArgs, signal: AbortSignal): wrapper.IWrapBaseObject[] {
   const suggestions = beatmap.info.customData._suggestions;
   const usesChroma =
      (Array.isArray(suggestions) && suggestions.includes('Chroma')) ||
      beatmap.requirements?.includes('Chroma');
   if (!usesChroma || isOneSaber(beatmap.info)) return [];

   const result: wrapper.IWrapBaseObject[] = [];
   const container = beatmap.noteContainer;
   const { cachedColor, distance } = createColorComparison();
   for (let i = 0; i < container.length; i++) {
      if (signal.aborted) return [];
      const note = container[i];
      if (!hasSaberColor(note)) continue;
      let sourceColor: CachedColor | undefined;
      for (let j = i + 1; j < container.length; j++) {
         if (signal.aborted) return [];
         const compareTo = container[j];
         if (!hasSaberColor(compareTo)) continue;
         sourceColor ??= cachedColor(precalculated(note.data)[PrecalculateKey.COLOR]);
         const compareToColor = precalculated(compareTo.data)[PrecalculateKey.COLOR];
         const deltaE = distance(sourceColor, compareToColor);
         const sameSaber = note.data.color === compareTo.data.color;
         if (sameSaber ? deltaE > SIMILAR_COLOR_THRESHOLD : deltaE < SIMILAR_COLOR_THRESHOLD)
            result.push(compareTo.data);
         if (sameSaber) break;
      }
   }
   return result.sort((a, b) => a.time - b.time);
}

function checkNoteColors(
   args: ICheckArgs,
   _params: IColorCheckParams,
   signal: AbortSignal,
): NoteResult[] {
   const colorScheme = args.info.colorSchemes[args.beatmap.info.colorSchemeId];
   const hasCustomColors =
      args.beatmap.info.customData?._colorLeft ||
      args.beatmap.info.customData?._colorRight ||
      colorScheme?.saberLeftColor ||
      colorScheme?.saberRightColor;
   const chromaSimilar = chromaColorCheck(args, signal);

   const results: NoteResult[] = [];
   if (hasCustomColors) {
      const [left, right] = args.beatmap.saberColors;
      const saberDistance = deltaE00(left, right);
      const arrowDistance = Math.min(deltaE00(arrowColor, left), deltaE00(arrowColor, right));
      if (saberDistance <= SIMILAR_COLOR_THRESHOLD) {
         results.push({
            kind: 'string',
            code: 'similar-note-color',
            label: `${colorSimilarityLabel(saberDistance)} note color (dE${round(saberDistance, 1)})`,
            text: 'suggest change to better differentiate between 2 note color',
            severity: 'warning',
         });
      }
      if (arrowDistance <= SIMILAR_COLOR_THRESHOLD) {
         results.push({
            kind: 'string',
            code: 'similar-arrow-note-color',
            label: `${colorSimilarityLabel(arrowDistance)} arrow note color (dE${round(arrowDistance, 1)})`,
            text: 'may be difficult to see the arrow',
            severity: 'warning',
         });
      }
   }
   if (chromaSimilar.length) {
      results.push({
         kind: 'time',
         code: 'problematic-chroma-color',
         label: 'Problematic Chroma Color',
         values: chromaSimilar,
         severity: 'warning',
      });
   }

   return results;
}

export const colorCheckExecutor = createNoteExecutor('colorCheck', checkNoteColors);

export { checkNoteColors as runLegacy };
