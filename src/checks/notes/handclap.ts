import { ICheckArgs } from '../../types';
import { ObjectContainerType } from '../../beatmap/container';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { isNotePointing, noteDistance } from '../../beatmap/objects';
import { NoteDirection, wrapper } from 'bsmap';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { handclapDefinition, type IHandclapParams } from './handclap.definition';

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
      if (currentNote.type !== ObjectContainerType.COLOR) continue;
      const currentData = currentNote.data;
      const currentTime = precalculated(currentData)[PrecalculateKey.SECOND_TIME];
      if (currentTime < lastTime + 0.01) continue;
      for (let j = i + 1; j < len; j++) {
         if (signal.aborted) return [];
         const compareTo = noteContainer[j];
         if (precalculated(compareTo.data)[PrecalculateKey.SECOND_TIME] > currentTime + 0.01) {
            break;
         }

         if (compareTo.type !== ObjectContainerType.COLOR) continue;
         const compareData = compareTo.data;
         if (currentData.color === compareData.color) continue;
         if (
            currentData.direction === NoteDirection.ANY ||
            compareData.direction === NoteDirection.ANY
         )
            continue;

         const distance = noteDistance(currentData, compareData);
         if (
            (distance <= 1 &&
               isNotePointing(currentData, compareData, 45) &&
               isNotePointing(compareData, currentData, 45)) ||
            (distance <= 1.5 &&
               isNotePointing(currentData, compareData, 30) &&
               isNotePointing(compareData, currentData, 30)) ||
            (distance <= 2 &&
               isNotePointing(currentData, compareData, 15) &&
               isNotePointing(compareData, currentData, 15)) ||
            (distance <= 1 &&
               !isNotePointing(currentData, compareData, 135 - 0.001) &&
               !isNotePointing(compareData, currentData, 135 - 0.001)) ||
            (distance <= 1.5 &&
               !isNotePointing(currentData, compareData, 160 - 0.001) &&
               !isNotePointing(compareData, currentData, 160 - 0.001))
         ) {
            result.push(currentData);
            lastTime = currentTime;
         }
      }
   }
   return result;
}

export function runLegacy(
   args: ICheckArgs,
   params: IHandclapParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = check(args, signal);

   if (result.length) {
      return [
         {
            severity: 'error',
            code: 'handclap-pattern',
            label: 'Handclap pattern',
            kind: 'time',
            values: result,
         },
      ];
   }
   return [];
}
export const handclapExecutor: ICheckExecutor<IHandclapParams> = {
   id: handclapDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(handclapDefinition.id, context, params, signal, runLegacy);
   },
};
