import { NoteColor, NoteDirection, NoteDirectionAngle, PosX, PosY } from 'bsmap';
import type { IBeatmapContainer } from '../../types';
import { PrecalculateKey, precalculated, type PreparedColorNote } from '../../beatmap/precalculate';
import { ObjectContainerType, type IObjectContainer } from '../../beatmap/container';
import { nextNoteSwing } from '../../beatmap/noteSwing';

// Inline advances its timing window before processing each object.
export function collectSwingAngleNotes(
   noteContainer: readonly IObjectContainer[],
   timeProcessor: IBeatmapContainer['timeProcessor'],
   signal: AbortSignal,
   matches: (note: PreparedColorNote, previousAngle: number) => boolean,
   check: 'inline' | 'double-directional',
   visit?: (entry: IObjectContainer, index: number) => void,
): PreparedColorNote[] {
   const lastNote: Record<number, PreparedColorNote> = {};
   const lastAngle: Record<number, number> = {};
   const startDot: Record<number, PreparedColorNote | null> = {};
   const swings: Record<number, PreparedColorNote[]> = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };
   const result: PreparedColorNote[] = [];
   const inline = check === 'inline';

   for (let index = 0; index < noteContainer.length; index++) {
      if (signal.aborted) return [];
      const entry = noteContainer[index];
      visit?.(entry, index);

      if (entry.type === ObjectContainerType.COLOR) {
         const note = entry.data;
         const color = note.color;
         const previous = lastNote[color];
         if (!previous) {
            lastAngle[color] = precalculated(note)[PrecalculateKey.ANGLE];
         } else if (nextNoteSwing(note, previous, timeProcessor, swings[color])) {
            if (startDot[color]) {
               startDot[color] = null;
               lastAngle[color] = (lastAngle[color] + 180) % 360;
            }
            if (matches(note, lastAngle[color])) result.push(note);
            if (note.direction === NoteDirection.ANY) startDot[color] = note;
            else lastAngle[color] = precalculated(note)[PrecalculateKey.ANGLE];
            swings[color] = [];
         } else {
            const dot = startDot[color];
            if (dot && matches(note, lastAngle[color])) {
               result.push(inline ? dot : note);
               startDot[color] = null;
               if (!inline) lastAngle[color] = precalculated(note)[PrecalculateKey.ANGLE];
            }
            if (note.direction !== NoteDirection.ANY) {
               if (!inline) startDot[color] = null;
               lastAngle[color] = precalculated(note)[PrecalculateKey.ANGLE];
            }
         }
         lastNote[color] = note;
         swings[color].push(note);
      } else if (entry.type === ObjectContainerType.BOMB) {
         const { posX, posY } = entry.data;
         if (posY !== PosY.BOTTOM && posY !== PosY.TOP) continue;
         const angle =
            NoteDirectionAngle[posY === PosY.BOTTOM ? NoteDirection.UP : NoteDirection.DOWN];
         if (posX === PosX.MIDDLE_LEFT) {
            lastAngle[NoteColor.RED] = angle;
            startDot[NoteColor.RED] = null;
         } else if (posX === PosX.MIDDLE_RIGHT) {
            lastAngle[NoteColor.BLUE] = angle;
            startDot[NoteColor.BLUE] = null;
         }
      }
   }
   return result;
}
