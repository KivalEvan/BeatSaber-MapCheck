import { ColorArray, wrapper, deltaE00, round } from 'bsmap';
import { ICheckArgs, IObjectContainer, ObjectContainerType } from '../../types';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor } from './transitionalNoteResults';
import { colorCheckDefinition, type IColorCheckParams } from './colorCheck.definition';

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
   // Prepared color vectors stay stable for this synchronous scan.
   const colorKeyCache = new Map<ColorArray, string>();
   const colorKey = (color: ColorArray): string => {
      let key = colorKeyCache.get(color);
      if (key === undefined) {
         key = String(color);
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
         const key = `${noteColorKey}|${colorKey(compareToColor)}`;
         let deltaE = deltaECache.get(key);
         if (deltaE === undefined) {
            deltaE = deltaE00(noteColor, compareToColor);
            deltaECache.set(key, deltaE);
         }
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
