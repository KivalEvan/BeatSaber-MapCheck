import { ICheckArgs } from '../../types';
import { IObjectContainerBomb, ObjectContainerType } from '../../beatmap/container';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { isNotePointing, noteDistance } from '../../beatmap/objects';
import { NoteDirection, wrapper } from 'bsmap';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { hammerHitDefinition, type IHammerHitParams } from './hammerHit.definition';

function checkLegacy(args: ICheckArgs, signal: AbortSignal) {
   const noteContainer = args.beatmap.noteContainer.filter(
      (n) => n.type === ObjectContainerType.BOMB || n.type === ObjectContainerType.COLOR,
   );

   const result: wrapper.IWrapColorNote[] = [];
   // to avoid multiple of stack popping up, ignore anything within this time
   let lastTime: number = 0;
   let lastIndex: number = 0;
   for (let i = 0, len = noteContainer.length; i < len; i++) {
      if (signal.aborted) return [];
      const currentNote = noteContainer[i];
      if (
         currentNote.type !== ObjectContainerType.COLOR ||
         precalculated(currentNote.data)[PrecalculateKey.SECOND_TIME] < lastTime + 0.01
      ) {
         continue;
      }
      for (let j = lastIndex; j < len; j++) {
         if (signal.aborted) return [];
         const compareTo = noteContainer[j];
         if (
            precalculated(compareTo.data)[PrecalculateKey.SECOND_TIME] + 0.125 <
            precalculated(currentNote.data)[PrecalculateKey.SECOND_TIME]
         ) {
            lastIndex = j;
            continue;
         }

         if (
            precalculated(compareTo.data)[PrecalculateKey.SECOND_TIME] >
            precalculated(currentNote.data)[PrecalculateKey.SECOND_TIME] + 0.075
         ) {
            break;
         }

         if (
            compareTo.type !== ObjectContainerType.BOMB ||
            currentNote.data.direction === NoteDirection.ANY
         ) {
            continue;
         }

         const distance = noteDistance(currentNote.data, compareTo.data);
         if (
            (distance <= 2 && isNotePointing(currentNote.data, compareTo.data, 15)) ||
            (distance <= 2 && !isNotePointing(currentNote.data, compareTo.data, 165 - 0.001))
         ) {
            result.push(currentNote.data);
            lastTime = precalculated(currentNote.data)[PrecalculateKey.SECOND_TIME];
         }
      }
   }
   return result;
}

function check(args: ICheckArgs, signal: AbortSignal) {
   if (signal.aborted) return [];

   const noteContainer = args.beatmap.noteContainer;
   const bombNotes: IObjectContainerBomb[] = [];
   let previousTime = -Infinity;
   let sortedBySecondTime = true;
   for (const note of noteContainer) {
      if (note.type !== ObjectContainerType.BOMB && note.type !== ObjectContainerType.COLOR) {
         continue;
      }
      const time = precalculated(note.data)[PrecalculateKey.SECOND_TIME];
      if (!Number.isFinite(time) || time < previousTime) sortedBySecondTime = false;
      previousTime = time;
      if (note.type === ObjectContainerType.BOMB) bombNotes.push(note);
   }
   if (!sortedBySecondTime) return checkLegacy(args, signal);

   const result: wrapper.IWrapColorNote[] = [];
   // to avoid multiple of stack popping up, ignore anything within this time
   let lastTime: number = 0;
   let windowStart = 0;
   let windowEnd = 0;
   for (let i = 0, len = noteContainer.length; i < len; i++) {
      if (signal.aborted) return [];
      const currentNote = noteContainer[i];
      if (currentNote.type !== ObjectContainerType.COLOR) continue;
      const currentTime = precalculated(currentNote.data)[PrecalculateKey.SECOND_TIME];
      if (currentTime < lastTime + 0.01) continue;

      while (windowStart < bombNotes.length) {
         if (signal.aborted) return [];
         if (
            !(
               precalculated(bombNotes[windowStart].data)[PrecalculateKey.SECOND_TIME] + 0.125 <
               currentTime
            )
         ) {
            break;
         }
         windowStart++;
      }
      while (windowEnd < bombNotes.length) {
         if (signal.aborted) return [];
         if (
            precalculated(bombNotes[windowEnd].data)[PrecalculateKey.SECOND_TIME] >
            currentTime + 0.075
         ) {
            break;
         }
         windowEnd++;
      }

      for (let j = windowStart; j < windowEnd; j++) {
         if (signal.aborted) return [];
         const compareTo = bombNotes[j];
         if (precalculated(compareTo.data)[PrecalculateKey.SECOND_TIME] + 0.125 < currentTime) {
            continue;
         }

         if (precalculated(compareTo.data)[PrecalculateKey.SECOND_TIME] > currentTime + 0.075) {
            break;
         }

         if (currentNote.data.direction === NoteDirection.ANY) {
            continue;
         }

         const distance = noteDistance(currentNote.data, compareTo.data);
         if (
            (distance <= 2 && isNotePointing(currentNote.data, compareTo.data, 15)) ||
            (distance <= 2 && !isNotePointing(currentNote.data, compareTo.data, 165 - 0.001))
         ) {
            result.push(currentNote.data);
            lastTime = currentTime;
         }
      }
   }
   return result;
}

export function runLegacy(
   args: ICheckArgs,
   params: IHammerHitParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = check(args, signal);

   if (result.length) {
      return [
         {
            severity: 'error',
            code: 'hammer-hit',
            label: 'Hammer hit',
            kind: 'time',
            values: result,
         },
      ];
   }
   return [];
}
export const hammerHitExecutor: ICheckExecutor<IHammerHitParams> = {
   id: hammerHitDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(hammerHitDefinition.id, context, params, signal, runLegacy);
   },
};
