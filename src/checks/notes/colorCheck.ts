import { ColorArray, wrapper, deltaE00, round } from 'bsmap';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { type IObjectContainer, ObjectContainerType } from '../../beatmap/container.ts';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor } from './transitionalNoteResults';
import { colorCheckDefinition, type IColorCheckParams } from './checks.definition.ts';

const arrowColor: ColorArray = [1, 1, 1];
const deltaELevels = [
   [2.5, 'Indistinguishable'],
   [10, 'Perceptible'],
   [20, 'Similar'],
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

function chromaColorCheck(map: ICheckArgs, signal: AbortSignal): wrapper.IWrapBaseObject[] {
   if (
      (!(
         Array.isArray(map.beatmap.info.customData._suggestions) &&
         map.beatmap.info.customData._suggestions.includes('Chroma')
      ) &&
         !map.beatmap.requirements?.includes('Chroma')) ||
      map.beatmap.info.customData._oneSaber ||
      map.beatmap.info.customData.oneSaber ||
      map.beatmap.info.characteristic === 'OneSaber'
   )
      return [];
   const result: wrapper.IWrapBaseObject[] = [];
   const deltaECache = new Map<string, number>();
   const container = map.beatmap.noteContainer;
   // Keep the last two misses per vector for repeated same- and opposite-saber comparisons.
   type CachedColor = {
      readonly color: ColorArray;
      readonly key: string;
      previous: ColorArray | undefined;
      distance: number | undefined;
      other: ColorArray | undefined;
      otherDistance: number | undefined;
   };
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
         const sameSaber = note.data.color === compareTo.data.color;
         if (sameSaber ? deltaE > 20 : deltaE < 20) result.push(compareTo.data);
         if (sameSaber) break;
      }
   }
   return result.sort((a, b) => a.time - b.time);
}

export function runLegacy(
   args: ICheckArgs,
   params: IColorCheckParams,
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
      const ccSimilar = deltaE00(left, right);
      const ccaSimilar = Math.min(deltaE00(arrowColor, left), deltaE00(arrowColor, right));
      if (ccSimilar <= 20) {
         results.push({
            kind: 'string',
            code: 'similar-note-color',
            label: `${colorSimilarityLabel(ccSimilar)} note color (dE${round(ccSimilar, 1)})`,
            text: 'suggest change to better differentiate between 2 note color',
            severity: 'warning',
         });
      }
      if (ccaSimilar <= 20) {
         results.push({
            kind: 'string',
            code: 'similar-arrow-note-color',
            label: `${colorSimilarityLabel(ccaSimilar)} arrow note color (dE${round(ccaSimilar, 1)})`,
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
export const colorCheckExecutor = createNoteExecutor(colorCheckDefinition, runLegacy);
