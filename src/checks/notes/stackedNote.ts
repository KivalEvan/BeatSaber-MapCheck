import { ICheckArgs, IBeatmapContainer } from '../../types';
import { isInline, wrapper } from 'bsmap';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { stackedNoteDefinition, type IStackedNoteParams } from './stackedNote.definition';

function checkNote(map: IBeatmapContainer, signal: AbortSignal) {
   const colorNotes = map.data.difficulty.colorNotes;

   const result: wrapper.IWrapBaseObject[] = [];
   // to avoid multiple of stack popping up, ignore anything within this time
   let lastTime: number = 0;
   for (let i = 0, len = colorNotes.length; i < len; i++) {
      if (signal.aborted) return [];
      if (precalculated(colorNotes[i])[PrecalculateKey.SECOND_TIME] < lastTime + 0.01) {
         continue;
      }
      for (let j = i + 1; j < len; j++) {
         if (signal.aborted) return [];
         if (
            precalculated(colorNotes[j])[PrecalculateKey.SECOND_TIME] >
            precalculated(colorNotes[i])[PrecalculateKey.SECOND_TIME] + 0.01
         ) {
            break;
         }
         if (isInline(colorNotes[j], colorNotes[i])) {
            result.push(colorNotes[i]);
            lastTime = precalculated(colorNotes[i])[PrecalculateKey.SECOND_TIME];
         }
      }
   }
   return result;
}

function checkBomb(map: IBeatmapContainer, signal: AbortSignal) {
   const njs = map.njs;
   const bombNotes = map.data.difficulty.bombNotes;

   const result: wrapper.IWrapBaseObject[] = [];
   for (let i = 0, len = bombNotes.length; i < len; i++) {
      if (signal.aborted) return [];
      for (let j = i + 1; j < len; j++) {
         if (signal.aborted) return [];
         // arbitrary break after 1s to not loop too much often
         if (
            precalculated(bombNotes[j])[PrecalculateKey.SECOND_TIME] >
            precalculated(bombNotes[i])[PrecalculateKey.SECOND_TIME] + 1
         ) {
            break;
         }
         if (
            isInline(bombNotes[i], bombNotes[j]) &&
            (njs.value <
               (precalculated(bombNotes[j])[PrecalculateKey.SECOND_TIME] -
                  precalculated(bombNotes[i])[PrecalculateKey.SECOND_TIME]) *
                  2 ||
               precalculated(bombNotes[j])[PrecalculateKey.SECOND_TIME] <
                  precalculated(bombNotes[i])[PrecalculateKey.SECOND_TIME] + 0.02)
         ) {
            result.push(bombNotes[i]);
         }
      }
   }
   return result;
}

export function runLegacy(
   args: ICheckArgs,
   params: IStackedNoteParams,
   signal: AbortSignal,
): NoteResult[] {
   const resultNote = checkNote(args.beatmap, signal);
   const resultBomb = checkBomb(args.beatmap, signal);

   const results: NoteResult[] = [];
   if (resultNote.length) {
      results.push({
         severity: 'error',
         code: 'stacked-note',
         label: 'Stacked note',
         kind: 'time',
         values: resultNote,
      });
   }
   if (resultBomb.length) {
      results.push({
         severity: 'error',
         code: 'stacked-bomb',
         label: 'Stacked bomb',
         kind: 'time',
         values: resultBomb,
      });
   }

   return results;
}
export const stackedNoteExecutor: ICheckExecutor<IStackedNoteParams> = {
   id: stackedNoteDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(stackedNoteDefinition.id, context, params, signal, runLegacy);
   },
};
