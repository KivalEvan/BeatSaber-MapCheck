import {
   NoteColor,
   NoteDirection,
   NoteDirectionAngle,
   PosX,
   PosY,
   lowestDifferenceMod,
} from 'bsmap';
import {
   type IBeatmapContainer,
   ObjectContainerType,
   IObjectContainer,
} from '../../beatmap/container.ts';
import {
   PrecalculateKey,
   precalculated,
   type PreparedColorNote,
} from '../../beatmap/precalculate.ts';
import { nextNoteSwing } from '../../beatmap/noteSwing.ts';
import { checkDirection } from 'bsmap/extensions/placement';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults.ts';
import {
   doubleDirectionalDefinition,
   type IDoubleDirectionalParams,
   inlineAngleDefinition,
   type IInlineAngleParams,
} from './checks.definition.ts';

// Inline advances its timing window before processing each object.
function collectSwingAngleNotes(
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

function checkDoubleDirectional(
   args: ICheckArgs,
   params: IDoubleDirectionalParams,
   signal: AbortSignal,
): NoteResult[] {
   const { timeProcessor, noteContainer } = args.beatmap;
   const result = collectSwingAngleNotes(
      noteContainer,
      timeProcessor,
      signal,
      (note, angle) => checkDirection(note, angle, 45, true),
      'double-directional',
   );

   return result.length
      ? [timedNoteResult('warning', 'double-directional', 'Double-directional', result)]
      : [];
}
export const doubleDirectionalExecutor = createNoteExecutor(
   doubleDirectionalDefinition,
   checkDoubleDirectional,
);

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

function checkInlineAngle(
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
export const inlineAngleExecutor = createNoteExecutor(inlineAngleDefinition, checkInlineAngle);
