import { ICheckArgs } from '../../types';
import { ObjectContainerType } from '../../beatmap/container';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { lowestDifferenceMod, NoteDirection, wrapper } from 'bsmap';
import { isNoteSwingable } from '../../beatmap/objects';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { parallelNotesDefinition, type IParallelNotesParams } from './parallelNotes.definition';

function check(args: ICheckArgs, signal: AbortSignal) {
   const noteContainer = args.beatmap.noteContainer.filter(
      (n) => n.type === ObjectContainerType.BOMB || n.type === ObjectContainerType.COLOR,
   );

   const result: wrapper.IWrapColorNote[] = [];
   // to avoid multiple of stack popping up, ignore anything within this time
   let lastTime: number = 0;
   for (let i = 0, len = noteContainer.length; i < len; i++) {
      if (signal.aborted) return [];
      const currentNote = noteContainer[i];
      if (
         currentNote.type !== ObjectContainerType.COLOR ||
         precalculated(currentNote.data)[PrecalculateKey.SECOND_TIME] < lastTime + 0.01
      ) {
         continue;
      }
      for (let j = i + 1; j < len; j++) {
         if (signal.aborted) return [];
         const compareTo = noteContainer[j];
         if (
            precalculated(compareTo.data)[PrecalculateKey.SECOND_TIME] >
            precalculated(currentNote.data)[PrecalculateKey.SECOND_TIME] + 0.01
         ) {
            break;
         }

         if (
            compareTo.type !== ObjectContainerType.COLOR ||
            currentNote.data.color !== compareTo.data.color ||
            currentNote.data.direction === NoteDirection.ANY ||
            compareTo.data.direction === NoteDirection.ANY ||
            lowestDifferenceMod(
               precalculated(currentNote.data)[PrecalculateKey.ANGLE],
               precalculated(compareTo.data)[PrecalculateKey.ANGLE],
               360,
            ) > 45
         ) {
            continue;
         }

         // if note is not within swingable path, then we can assume it is parallel note
         if (!isNoteSwingable(currentNote.data, compareTo.data, 30)) {
            result.push(currentNote.data);
            lastTime = precalculated(currentNote.data)[PrecalculateKey.SECOND_TIME];
         }
      }
   }
   return result;
}

export function runLegacy(
   args: ICheckArgs,
   params: IParallelNotesParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = check(args, signal);

   if (result.length) {
      return [
         {
            severity: 'error',
            code: 'parallel-notes',
            label: 'Parallel notes',
            kind: 'time',
            values: result,
         },
      ];
   }
   return [];
}
export const parallelNotesExecutor: ICheckExecutor<IParallelNotesParams> = {
   id: parallelNotesDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(parallelNotesDefinition.id, context, params, signal, runLegacy);
   },
};
