import type { PreparedColorNote } from '../../beatmap/precalculate';
import {
   degToRad,
   NoteColor,
   NoteDirection,
   NoteDirectionSpace,
   Vector2,
   vectorDistance,
   wrapper,
} from 'bsmap';
import { ICheckArgs } from '../../types';
import * as placement from 'bsmap/extensions/placement';
import { nextNoteSwing } from '../../beatmap/noteSwing';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import { hitboxStairDefinition, type IHitboxStairParams } from './hitboxStair.definition';

function isDouble(
   note: PreparedColorNote,
   nc: PreparedColorNote[],
   index: number,
   signal: AbortSignal,
): boolean {
   for (let i = index, len = nc.length; i < len; i++) {
      if (signal.aborted) return false;
      if (nc[i].time < note.time + 0.01 && nc[i].color !== note.color) return true;
      if (nc[i].time > note.time + 0.01) return false;
   }
   return false;
}

function check(args: ICheckArgs, signal: AbortSignal) {
   const { timeProcessor } = args.beatmap;
   const notes = args.beatmap.orderedDifficulty.colorNotes;
   const hitboxTime = 0.15;

   const lastNote: { [key: number]: PreparedColorNote } = {};
   const lastNoteDirection: { [key: number]: number } = {};
   const lastSpeed: { [key: number]: number } = {};
   const swingNoteArray: { [key: number]: PreparedColorNote[] } = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };
   const noteOccupiedSpace: { [key: number]: Vector2 } = {
      [NoteColor.RED]: [-999, -999],
      [NoteColor.BLUE]: [-999, -999],
   };

   const result: wrapper.IWrapColorNote[] = [];
   for (let i = 0, len = notes.length; i < len; i++) {
      if (signal.aborted) return [];
      const note = notes[i];
      const color = note.color;
      const previous = lastNote[color];
      const startsSwing =
         !previous || nextNoteSwing(note, previous, timeProcessor, swingNoteArray[color]);
      if (startsSwing && previous) {
         lastSpeed[color] =
            precalculated(note)[PrecalculateKey.SECOND_TIME] -
            precalculated(previous)[PrecalculateKey.SECOND_TIME];
         swingNoteArray[color] = [];
      }
      if (startsSwing || placement.isEndNote(note, previous, lastNoteDirection[color])) {
         const dot = note.direction === NoteDirection.ANY;
         const occupied = noteOccupiedSpace[color];
         if (dot && startsSwing) {
            occupied[0] = -999;
            occupied[1] = -999;
         } else {
            const [x, y] = precalculated(note)[PrecalculateKey.POSITION];
            if (dot) {
               const space = NoteDirectionSpace[lastNoteDirection[color] as 0];
               occupied[0] = x + (space?.[0] || 0);
               occupied[1] = y + (space?.[1] || 0);
            } else {
               const [dx, dy] = getOccupiedSpace(note);
               occupied[0] = x + dx;
               occupied[1] = y + dy;
            }
         }
         if (startsSwing || !dot) lastNoteDirection[color] = note.direction;
      }
      const otherColor = (color + 1) % 2;
      const other = lastNote[otherColor];
      if (previous && other) {
         const elapsed =
            precalculated(note)[PrecalculateKey.SECOND_TIME] -
            precalculated(other)[PrecalculateKey.SECOND_TIME];
         if (
            elapsed !== 0 &&
            elapsed < Math.min(hitboxTime, lastSpeed[otherColor]) &&
            vectorDistance(
               precalculated(note)[PrecalculateKey.POSITION],
               noteOccupiedSpace[otherColor],
            ) < 0.5 &&
            !isDouble(note, notes, i, signal)
         ) {
            result.push(note);
         }
      }
      lastNote[color] = note;
      swingNoteArray[color].push(note);
   }
   return result;
}

export function runLegacy(
   args: ICheckArgs,
   params: IHitboxStairParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = check(args, signal);

   return result.length
      ? [timedNoteResult('rank', 'hitbox-staircase', 'Hitbox staircase', result)]
      : [];
}

function getOccupiedSpace(note: PreparedColorNote): Vector2 {
   const angle = degToRad(precalculated(note)[PrecalculateKey.ANGLE] + 90);
   return [-Math.cos(angle), -Math.sin(angle)];
}
export const hitboxStairExecutor = createNoteExecutor(hitboxStairDefinition, runLegacy);
