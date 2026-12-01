import { NoteColor, NoteDirection, NoteDirectionAngle, PosX, PosY, wrapper } from 'bsmap';
import { ICheckArgs, IBeatmapContainer } from '../../types';
import { ObjectContainerType } from '../../beatmap/container';
import * as placement from 'bsmap/extensions/placement';
import { nextNoteSwing } from '../../beatmap/noteSwing';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import {
   doubleDirectionalDefinition,
   type IDoubleDirectionalParams,
} from './doubleDirectional.definition';

function check(beatmapItem: IBeatmapContainer, signal: AbortSignal) {
   const timeProcessor = beatmapItem.timeProcessor;
   const noteContainer = beatmapItem.noteContainer;
   const lastNote: { [key: number]: wrapper.IWrapColorNote } = {};
   const lastNoteAngle: { [key: number]: number } = {};
   const startNoteDot: { [key: number]: wrapper.IWrapColorNote | null } = {};
   const swingNoteArray: { [key: number]: wrapper.IWrapColorNote[] } = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };

   const arr: wrapper.IWrapColorNote[] = [];
   for (let i = 0, len = noteContainer.length; i < len; i++) {
      if (signal.aborted) return [];
      const note = noteContainer[i];
      if (note.type === ObjectContainerType.COLOR && lastNote[note.data.color]) {
         if (
            nextNoteSwing(
               note.data,
               lastNote[note.data.color],
               timeProcessor,
               swingNoteArray[note.data.color],
            )
         ) {
            if (startNoteDot[note.data.color]) {
               startNoteDot[note.data.color] = null;
               lastNoteAngle[note.data.color] = (lastNoteAngle[note.data.color] + 180) % 360;
            }
            if (placement.checkDirection(note.data, lastNoteAngle[note.data.color], 45, true)) {
               arr.push(note.data);
            }
            if (note.data.direction === NoteDirection.ANY) {
               startNoteDot[note.data.color] = note.data;
            } else {
               lastNoteAngle[note.data.color] = precalculated(note.data)[PrecalculateKey.ANGLE];
            }
            swingNoteArray[note.data.color] = [];
         } else {
            if (
               startNoteDot[note.data.color] &&
               placement.checkDirection(note.data, lastNoteAngle[note.data.color], 45, true)
            ) {
               arr.push(note.data);
               startNoteDot[note.data.color] = null;
               lastNoteAngle[note.data.color] = precalculated(note.data)[PrecalculateKey.ANGLE];
            }
            if (note.data.direction !== NoteDirection.ANY) {
               startNoteDot[note.data.color] = null;
               lastNoteAngle[note.data.color] = precalculated(note.data)[PrecalculateKey.ANGLE];
            }
         }
      } else if (note.type === ObjectContainerType.COLOR) {
         lastNoteAngle[note.data.color] = precalculated(note.data)[PrecalculateKey.ANGLE];
      }
      if (note.type === ObjectContainerType.COLOR) {
         lastNote[note.data.color] = note.data;
         swingNoteArray[note.data.color].push(note.data);
      }
      if (note.type === ObjectContainerType.BOMB) {
         // on bottom row
         if (note.data.posY === PosY.BOTTOM) {
            //on right center
            if (note.data.posX === PosX.MIDDLE_LEFT) {
               lastNoteAngle[NoteColor.RED] = NoteDirectionAngle[NoteDirection.UP];
               startNoteDot[NoteColor.RED] = null;
            }
            //on left center
            if (note.data.posX === PosX.MIDDLE_RIGHT) {
               lastNoteAngle[NoteColor.BLUE] = NoteDirectionAngle[NoteDirection.UP];
               startNoteDot[NoteColor.BLUE] = null;
            }
            //on top row
         }
         if (note.data.posY === PosY.TOP) {
            //on right center
            if (note.data.posX === PosX.MIDDLE_LEFT) {
               lastNoteAngle[NoteColor.RED] = NoteDirectionAngle[NoteDirection.DOWN];
               startNoteDot[NoteColor.RED] = null;
            }
            //on left center
            if (note.data.posX === PosX.MIDDLE_RIGHT) {
               lastNoteAngle[NoteColor.BLUE] = NoteDirectionAngle[NoteDirection.DOWN];
               startNoteDot[NoteColor.BLUE] = null;
            }
         }
      }
   }
   return arr;
}

export function runLegacy(
   args: ICheckArgs,
   params: IDoubleDirectionalParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = check(args.beatmap, signal);

   return result.length
      ? [timedNoteResult('warning', 'double-directional', 'Double-directional', result)]
      : [];
}
export const doubleDirectionalExecutor = createNoteExecutor(doubleDirectionalDefinition, runLegacy);
