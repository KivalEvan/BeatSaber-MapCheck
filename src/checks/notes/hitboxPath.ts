import { ICheckArgs } from '../../types';
import { ObjectContainerType } from '../../beatmap/container';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { isNotePointing, noteDistance } from '../../beatmap/objects';
import { NoteDirection, wrapper } from 'bsmap';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { hitboxPathDefinition, type IHitboxPathParams } from './hitboxPath.definition';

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
         precalculated(currentNote.data)[PrecalculateKey.SECOND_TIME] < lastTime + 0.01 ||
         currentNote.data.direction === NoteDirection.ANY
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
            compareTo.type === ObjectContainerType.COLOR &&
            currentNote.data.color === compareTo.data.color
         ) {
            continue;
         }
         if (
            noteDistance(currentNote.data, compareTo.data) <= 2 &&
            (!isNotePointing(currentNote.data, compareTo.data, 150) ||
               (compareTo.type === ObjectContainerType.COLOR &&
                  compareTo.data.direction !== NoteDirection.ANY &&
                  !isNotePointing(compareTo.data, currentNote.data, 150)))
         ) {
            result.push(currentNote.data);
            lastTime = precalculated(currentNote.data)[PrecalculateKey.SECOND_TIME];
         }
      }
   }
   return result;
}

export function runLegacy(
   args: ICheckArgs,
   params: IHitboxPathParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = check(args, signal);

   if (result.length) {
      return [
         {
            severity: 'error',
            code: 'hitbox-path',
            label: 'Hitbox path',
            kind: 'time',
            values: result,
         },
      ];
   }
   return [];
}
export const hitboxPathExecutor: ICheckExecutor<IHitboxPathParams> = {
   id: hitboxPathDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(hitboxPathDefinition.id, context, params, signal, runLegacy);
   },
};
