import type { PreparedColorNote } from '../../beatmap/precalculate';
import { NoteColor, NoteDirection, NoteDirectionAngle, PosX, PosY, wrapper } from 'bsmap';
import * as placement from 'bsmap/extensions/placement';
import { nextNoteSwing } from '../../beatmap/noteSwing';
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
   const lastNote: { [key: number]: PreparedColorNote } = {};
   const lastAngle: { [key: number]: number } = {};
   const startDot: { [key: number]: PreparedColorNote | null } = {};
   const swings: { [key: number]: PreparedColorNote[] } = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };
   const result: wrapper.IWrapColorNote[] = [];
   let lastTime = 0;
   let lastIndex = 0;
   let windowStart = noteContainer.length
      ? precalculated(noteContainer[0].data)[PrecalculateKey.SECOND_TIME]
      : 0;
   for (let i = 0; i < noteContainer.length; i++) {
      if (signal.aborted) return [];
      const note = noteContainer[i];
      const time = precalculated(note.data)[PrecalculateKey.SECOND_TIME];
      if (orderedTimes) {
         while (lastIndex < i && time - windowStart > params.maxTime) {
            lastIndex++;
            windowStart = precalculated(noteContainer[lastIndex].data)[PrecalculateKey.SECOND_TIME];
         }
      } else if (lastTime + params.maxTime < time) {
         lastTime = time;
         lastIndex = i;
      }
      if (note.type === ObjectContainerType.COLOR && lastNote[note.data.color]) {
         if (
            nextNoteSwing(
               note.data,
               lastNote[note.data.color],
               timeProcessor,
               swings[note.data.color],
            )
         ) {
            if (startDot[note.data.color]) {
               startDot[note.data.color] = null;
               lastAngle[note.data.color] = (lastAngle[note.data.color] + 180) % 360;
            }
            if (
               checkInline(note.data, noteContainer, lastIndex, time, params.maxTime, signal) &&
               placement.checkDirection(note.data, lastAngle[note.data.color], 90, true)
            )
               result.push(note.data);
            if (note.data.direction === NoteDirection.ANY) startDot[note.data.color] = note.data;
            else lastAngle[note.data.color] = precalculated(note.data)[PrecalculateKey.ANGLE];
            swings[note.data.color] = [];
         } else {
            if (
               startDot[note.data.color] &&
               checkInline(note.data, noteContainer, lastIndex, time, params.maxTime, signal) &&
               placement.checkDirection(note.data, lastAngle[note.data.color], 90, true)
            ) {
               result.push(startDot[note.data.color]!);
               startDot[note.data.color] = null;
            }
            if (note.data.direction !== NoteDirection.ANY)
               lastAngle[note.data.color] = precalculated(note.data)[PrecalculateKey.ANGLE];
         }
      } else if (note.type === ObjectContainerType.COLOR)
         lastAngle[note.data.color] = precalculated(note.data)[PrecalculateKey.ANGLE];
      if (note.type === ObjectContainerType.COLOR) {
         lastNote[note.data.color] = note.data;
         swings[note.data.color].push(note.data);
      }
      if (note.type === ObjectContainerType.BOMB) {
         if (note.data.posY === PosY.BOTTOM) {
            if (note.data.posX === PosX.MIDDLE_LEFT) {
               lastAngle[NoteColor.RED] = NoteDirectionAngle[NoteDirection.UP];
               startDot[NoteColor.RED] = null;
            }
            if (note.data.posX === PosX.MIDDLE_RIGHT) {
               lastAngle[NoteColor.BLUE] = NoteDirectionAngle[NoteDirection.UP];
               startDot[NoteColor.BLUE] = null;
            }
         }
         if (note.data.posY === PosY.TOP) {
            if (note.data.posX === PosX.MIDDLE_LEFT) {
               lastAngle[NoteColor.RED] = NoteDirectionAngle[NoteDirection.DOWN];
               startDot[NoteColor.RED] = null;
            }
            if (note.data.posX === PosX.MIDDLE_RIGHT) {
               lastAngle[NoteColor.BLUE] = NoteDirectionAngle[NoteDirection.DOWN];
               startDot[NoteColor.BLUE] = null;
            }
         }
      }
   }
   return result.length
      ? [timedNoteResult('warning', 'inline-sharp-angle', 'Inline sharp angle', result)]
      : [];
}
export const inlineAngleExecutor = createNoteExecutor(inlineAngleDefinition, runLegacy);
