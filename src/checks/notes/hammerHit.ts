import { ICheckArgs } from '../../types';
import { IObjectContainerBomb, ObjectContainerType } from '../../beatmap/container';
import { PrecalculateKey, precalculated, type PreparedColorNote } from '../../beatmap/precalculate';
import { isNotePointing, noteDistance } from '../../beatmap/objects';
import { NoteDirection } from 'bsmap';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import { hammerHitDefinition, type IHammerHitParams } from './hammerHit.definition';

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
   // On unsorted times, preserve the old full scan and its last rejected index.
   const relevant = sortedBySecondTime
      ? noteContainer
      : noteContainer.filter(
           (note) =>
              note.type === ObjectContainerType.BOMB || note.type === ObjectContainerType.COLOR,
        );
   const candidates = sortedBySecondTime ? bombNotes : relevant;
   const result: PreparedColorNote[] = [];
   let lastTime = -Infinity;
   let start = 0;
   for (const current of relevant) {
      if (signal.aborted) return [];
      if (current.type !== ObjectContainerType.COLOR) continue;
      const time = precalculated(current.data)[PrecalculateKey.SECOND_TIME];
      if (time < lastTime + 0.01) continue;

      for (let index = start; index < candidates.length; index++) {
         if (signal.aborted) return [];
         const target = candidates[index];
         const targetTime = precalculated(target.data)[PrecalculateKey.SECOND_TIME];
         if (targetTime + 0.125 < time) {
            start = sortedBySecondTime ? index + 1 : index;
            continue;
         }
         if (targetTime > time + 0.075) break;
         if (
            target.type !== ObjectContainerType.BOMB ||
            current.data.direction === NoteDirection.ANY
         )
            continue;

         if (
            noteDistance(current.data, target.data) <= 2 &&
            (isNotePointing(current.data, target.data, 15) ||
               !isNotePointing(current.data, target.data, 165 - 0.001))
         ) {
            result.push(current.data);
            lastTime = time;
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

   return result.length ? [timedNoteResult('error', 'hammer-hit', 'Hammer hit', result)] : [];
}
export const hammerHitExecutor = createNoteExecutor(hammerHitDefinition, runLegacy);
