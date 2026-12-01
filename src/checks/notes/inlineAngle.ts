import type { PreparedColorNote } from '../../beatmap/precalculate';
import { lowestDifferenceMod, NoteDirection } from 'bsmap';
import { collectSwingAngleNotes } from './swingAngleNotes';
import { ICheckArgs } from '../../types';
import { IObjectContainer, ObjectContainerType } from '../../beatmap/container';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import { inlineAngleDefinition, type IInlineAngleParams } from './inlineAngle.definition';

const inlineDistance = 0.25;

function checkInline(
   current: PreparedColorNote,
   compares: IObjectContainer[],
   index: number,
   time: number,
   maxTime: number,
   signal: AbortSignal,
) {
   const [x, y] = precalculated(current)[PrecalculateKey.POSITION];
   for (let i = index; ; i++) {
      const compare = compares[i];
      const otherTime = precalculated(compare.data)[PrecalculateKey.SECOND_TIME];
      if (signal.aborted || !(otherTime < time)) return false;
      if (compare.type !== ObjectContainerType.COLOR || !(time - otherTime <= maxTime)) continue;
      const [otherX, otherY] = precalculated(compare.data)[PrecalculateKey.POSITION];
      const dx = otherX - x;
      const dy = otherY - y;
      if (Math.abs(dx) >= inlineDistance || Math.abs(dy) >= inlineDistance) continue;
      if (Math.sqrt(Math.pow(dx, 2) + Math.pow(dy, 2)) < inlineDistance) return true;
   }
}

function isSharpAngle(note: PreparedColorNote, previousAngle: number) {
   return (
      note.direction !== NoteDirection.ANY &&
      lowestDifferenceMod(precalculated(note)[PrecalculateKey.ANGLE], previousAngle, 360) <= 90
   );
}

export function runLegacy(
   args: ICheckArgs,
   params: IInlineAngleParams,
   signal: AbortSignal,
): NoteResult[] {
   if (signal.aborted) return [];
   const { timeProcessor, noteContainer } = args.beatmap;
   // Permissive timing can produce a non-monotone sequence. Retain its previous scan.
   let orderedTimes = true;
   let previousTime = -Infinity;
   for (const entry of noteContainer) {
      const time = precalculated(entry.data)[PrecalculateKey.SECOND_TIME];
      if (!Number.isFinite(time) || time < previousTime) {
         orderedTimes = false;
         break;
      }
      previousTime = time;
   }
   let lastTime = 0;
   let lastIndex = 0;
   let windowStart = noteContainer.length
      ? precalculated(noteContainer[0].data)[PrecalculateKey.SECOND_TIME]
      : 0;
   let time = 0;
   const result = collectSwingAngleNotes(
      noteContainer,
      timeProcessor,
      signal,
      (note, angle) =>
         isSharpAngle(note, angle) &&
         checkInline(note, noteContainer, lastIndex, time, params.maxTime, signal),
      'inline',
      (entry, index) => {
         time = precalculated(entry.data)[PrecalculateKey.SECOND_TIME];
         if (orderedTimes) {
            while (lastIndex < index && time - windowStart > params.maxTime) {
               lastIndex++;
               windowStart = precalculated(noteContainer[lastIndex].data)[
                  PrecalculateKey.SECOND_TIME
               ];
            }
         } else if (lastTime + params.maxTime < time) {
            lastTime = time;
            lastIndex = index;
         }
      },
   );
   return result.length
      ? [timedNoteResult('warning', 'inline-sharp-angle', 'Inline sharp angle', result)]
      : [];
}
export const inlineAngleExecutor = createNoteExecutor(inlineAngleDefinition, runLegacy);
