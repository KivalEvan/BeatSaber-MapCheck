import {
   ColorArray,
   ColorScheme,
   EnvironmentSchemeName,
   wrapper,
   colorFrom,
   deltaE00,
   round,
} from 'bsmap';
import { ICheckArgs, IObjectContainer, ObjectContainerType } from '../../types';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor } from './transitionalNoteResults';
import { colorCheckDefinition, type IColorCheckParams } from './colorCheck.definition';

const arrowColor: ColorArray = [1, 1, 1];
const deltaELevel: { [key: number]: string } = {
   2.5: 'Indistinguishable',
   10: 'Perceptible',
   20: 'Similar',
   40: 'Different',
   100: 'Opposite',
};
function levelMsg(level: { [key: number]: string }, perc: number): string {
   return level[parseFloat(Object.keys(level).find((s) => parseFloat(s) >= perc) ?? '100')];
}
function colors(map: ICheckArgs) {
   const scheme = map.info.colorSchemes[map.beatmap.info.colorSchemeId];
   const fallback = ColorScheme[EnvironmentSchemeName[map.beatmap.environment] ?? 'The First'];
   return [
      map.beatmap.info.customData?._colorLeft ?? scheme?.saberLeftColor ?? fallback._colorLeft,
      map.beatmap.info.customData?._colorRight ?? scheme?.saberRightColor ?? fallback._colorRight,
   ] as const;
}
function customColorSimilarity(map: ICheckArgs) {
   const [left, right] = colors(map);
   return left && right ? deltaE00(colorFrom(left), colorFrom(right)) : 100;
}
function customColorArrowSimilarity(map: ICheckArgs) {
   const [left, right] = colors(map);
   return Math.min(
      left ? deltaE00(arrowColor, colorFrom(left)) : 100,
      right ? deltaE00(arrowColor, colorFrom(right)) : 100,
   );
}
const deltaECache = new Map<string, number>();
function hasSaberColor(item: IObjectContainer) {
   return (
      item.type === ObjectContainerType.COLOR ||
      item.type === ObjectContainerType.ARC ||
      item.type === ObjectContainerType.CHAIN
   );
}

function chromaColorCheck(map: ICheckArgs, signal: AbortSignal): wrapper.IWrapBaseObject[] {
   if (
      (!map.beatmap.info.customData._suggestions?.includes('Chroma') &&
         !map.beatmap.info.customData._requirements?.includes('Chroma')) ||
      map.beatmap.info.customData._oneSaber ||
      map.beatmap.info.customData.oneSaber ||
      map.beatmap.info.characteristic === 'OneSaber'
   )
      return [];
   const result: wrapper.IWrapBaseObject[] = [];
   const container = map.beatmap.noteContainer;
   // Prepared color vectors stay stable for this synchronous scan.
   const colorKeyCache = new Map<ColorArray, string>();
   const colorKey = (color: ColorArray): string => {
      let key = colorKeyCache.get(color);
      if (key === undefined) {
         key = color.toString();
         colorKeyCache.set(color, key);
      }
      return key;
   };
   for (let i = 0; i < container.length; i++) {
      if (signal.aborted) return [];
      const note = container[i];
      if (!hasSaberColor(note)) continue;
      let noteColor: ColorArray | undefined;
      let noteColorKey = '';
      for (let j = i + 1; j < container.length; j++) {
         if (signal.aborted) return [];
         const compareTo = container[j];
         if (!hasSaberColor(compareTo)) continue;
         if (noteColor === undefined) {
            noteColor = precalculated(note.data)[PrecalculateKey.COLOR];
            noteColorKey = colorKey(noteColor);
         }
         const compareToColor = precalculated(compareTo.data)[PrecalculateKey.COLOR];
         const key = noteColorKey + colorKey(compareToColor);
         const deltaE = deltaECache.get(key) ?? deltaE00(noteColor, compareToColor);
         deltaECache.set(key, deltaE);
         if (
            (note.data.color === compareTo.data.color && deltaE > 20) ||
            (note.data.color !== compareTo.data.color && deltaE < 20)
         )
            result.push(compareTo.data);
         if (note.data.color === compareTo.data.color) break;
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
   if (
      !args.beatmap.info.customData?._colorLeft &&
      !args.beatmap.info.customData?._colorRight &&
      !colorScheme?.saberLeftColor &&
      !colorScheme?.saberRightColor
   ) {
      return [];
   }

   const ccSimilar = customColorSimilarity(args);
   const ccaSimilar = customColorArrowSimilarity(args);
   const chromaSimilar = chromaColorCheck(args, signal);

   const results: NoteResult[] = [];
   if (ccSimilar <= 20) {
      results.push({
         kind: 'string',
         code: 'similar-note-color',
         label: `${levelMsg(deltaELevel, ccSimilar)} note color (dE${round(ccSimilar, 1)})`,
         text: 'suggest change to better differentiate between 2 note color',
         severity: 'warning',
      });
   }
   if (ccaSimilar <= 20) {
      results.push({
         kind: 'string',
         code: 'similar-arrow-note-color',
         label: `${levelMsg(deltaELevel, ccaSimilar)} arrow note color (dE${round(ccaSimilar, 1)})`,
         text: 'may be difficult to see the arrow',
         severity: 'warning',
      });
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
