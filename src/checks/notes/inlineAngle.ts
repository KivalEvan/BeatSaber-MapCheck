import type { PreparedColorNote } from '../../beatmap/precalculate';
import { NoteColor, NoteDirection, NoteDirectionAngle, PosX, PosY, wrapper } from 'bsmap';
import * as placement from 'bsmap/extensions/placement';
import * as swing from 'bsmap/extensions/swing';
import { ICheckArgs } from '../../types';
import { IObjectContainer, ObjectContainerType } from '../../beatmap/container';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { noteDistance } from '../../beatmap/objects';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { inlineAngleDefinition, type IInlineAngleParams } from './inlineAngle.definition';

function checkInline(
   current: PreparedColorNote,
   compares: IObjectContainer[],
   index: number,
   maxTime: number,
   signal: AbortSignal,
) {
   for (
      let i = index;
      precalculated(compares[i].data)[PrecalculateKey.SECOND_TIME] <
      precalculated(current)[PrecalculateKey.SECOND_TIME];
      i++
   ) {
      if (signal.aborted) return false;
      const compare = compares[i];
      if (compare.type !== ObjectContainerType.COLOR) continue;
      if (
         noteDistance(current, compare.data) < 0.25 &&
         precalculated(current)[PrecalculateKey.SECOND_TIME] -
            precalculated(compare.data)[PrecalculateKey.SECOND_TIME] <=
            maxTime
      )
         return true;
   }
   return false;
}
export function runLegacy(
   args: ICheckArgs,
   params: IInlineAngleParams,
   signal: AbortSignal,
): NoteResult[] {
   const { timeProcessor, noteContainer } = args.beatmap;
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
   for (let i = 0; i < noteContainer.length; i++) {
      if (signal.aborted) return [];
      const note = noteContainer[i];
      if (lastTime + params.maxTime < precalculated(note.data)[PrecalculateKey.SECOND_TIME]) {
         lastTime = precalculated(note.data)[PrecalculateKey.SECOND_TIME];
         lastIndex = i;
      }
      if (note.type === ObjectContainerType.COLOR && lastNote[note.data.color]) {
         if (
            swing.next(note.data, lastNote[note.data.color], timeProcessor, swings[note.data.color])
         ) {
            if (startDot[note.data.color]) {
               startDot[note.data.color] = null;
               lastAngle[note.data.color] = (lastAngle[note.data.color] + 180) % 360;
            }
            if (
               checkInline(note.data, noteContainer, lastIndex, params.maxTime, signal) &&
               placement.checkDirection(note.data, lastAngle[note.data.color], 90, true)
            )
               result.push(note.data);
            if (note.data.direction === NoteDirection.ANY) startDot[note.data.color] = note.data;
            else lastAngle[note.data.color] = precalculated(note.data)[PrecalculateKey.ANGLE];
            swings[note.data.color] = [];
         } else {
            if (
               startDot[note.data.color] &&
               checkInline(note.data, noteContainer, lastIndex, params.maxTime, signal) &&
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
      ? [
           {
              severity: 'warning',
              code: 'inline-sharp-angle',
              label: 'Inline sharp angle',
              kind: 'time',
              values: result,
           },
        ]
      : [];
}
export const inlineAngleExecutor: ICheckExecutor<IInlineAngleParams> = {
   id: inlineAngleDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(inlineAngleDefinition.id, context, params, signal, runLegacy);
   },
};
