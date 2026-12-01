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
import * as swing from 'bsmap/extensions/swing';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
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
   const notes = args.beatmap.data.difficulty.colorNotes;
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
      const occupiedSpace = getOccupiedSpace(note);
      if (lastNote[note.color]) {
         if (swing.next(note, lastNote[note.color], timeProcessor, swingNoteArray[note.color])) {
            lastSpeed[note.color] =
               precalculated(note)[PrecalculateKey.SECOND_TIME] -
               precalculated(lastNote[note.color])[PrecalculateKey.SECOND_TIME];
            if (note.direction !== NoteDirection.ANY) {
               noteOccupiedSpace[note.color][0] =
                  precalculated(note)[PrecalculateKey.POSITION][0] + occupiedSpace[0];
               noteOccupiedSpace[note.color][1] =
                  precalculated(note)[PrecalculateKey.POSITION][1] + occupiedSpace[1];
            } else {
               noteOccupiedSpace[note.color][0] = -999;
               noteOccupiedSpace[note.color][1] = -999;
            }
            swingNoteArray[note.color] = [];
            lastNoteDirection[note.color] = note.direction;
         } else if (
            placement.isEndNote(note, lastNote[note.color], lastNoteDirection[note.color])
         ) {
            if (note.direction !== NoteDirection.ANY) {
               noteOccupiedSpace[note.color][0] =
                  precalculated(note)[PrecalculateKey.POSITION][0] + occupiedSpace[0];
               noteOccupiedSpace[note.color][1] =
                  precalculated(note)[PrecalculateKey.POSITION][1] + occupiedSpace[1];
               lastNoteDirection[note.color] = note.direction;
            } else {
               noteOccupiedSpace[note.color][0] =
                  precalculated(note)[PrecalculateKey.POSITION][0] +
                  (NoteDirectionSpace[lastNoteDirection[note.color] as 0]?.[0] || 0);
               noteOccupiedSpace[note.color][1] =
                  precalculated(note)[PrecalculateKey.POSITION][1] +
                  (NoteDirectionSpace[lastNoteDirection[note.color] as 0]?.[1] || 0);
            }
         }
         if (
            lastNote[(note.color + 1) % 2] &&
            precalculated(note)[PrecalculateKey.SECOND_TIME] -
               precalculated(lastNote[(note.color + 1) % 2])[PrecalculateKey.SECOND_TIME] !==
               0 &&
            precalculated(note)[PrecalculateKey.SECOND_TIME] -
               precalculated(lastNote[(note.color + 1) % 2])[PrecalculateKey.SECOND_TIME] <
               Math.min(hitboxTime, lastSpeed[(note.color + 1) % 2])
         ) {
            if (
               vectorDistance(
                  precalculated(note)[PrecalculateKey.POSITION],
                  noteOccupiedSpace[(note.color + 1) % 2],
               ) < 0.5 &&
               !isDouble(note, args.beatmap.data.difficulty.colorNotes, i, signal)
            ) {
               result.push(note);
            }
         }
      } else {
         if (note.direction !== NoteDirection.ANY) {
            noteOccupiedSpace[note.color][0] =
               precalculated(note)[PrecalculateKey.POSITION][0] + occupiedSpace[0];
            noteOccupiedSpace[note.color][1] =
               precalculated(note)[PrecalculateKey.POSITION][1] + occupiedSpace[1];
         } else {
            noteOccupiedSpace[note.color][0] = -999;
            noteOccupiedSpace[note.color][1] = -999;
         }
         lastNoteDirection[note.color] = note.direction;
      }
      lastNote[note.color] = note;
      swingNoteArray[note.color].push(note);
   }
   return result;
}

export function runLegacy(
   args: ICheckArgs,
   params: IHitboxStairParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = check(args, signal);

   if (result.length) {
      return [
         {
            severity: 'rank',
            code: 'hitbox-staircase',
            label: 'Hitbox staircase',
            kind: 'time',
            values: result,
         },
      ];
   }
   return [];
}

function getOccupiedSpace(note: PreparedColorNote): Vector2 {
   const angle = precalculated(note)[PrecalculateKey.ANGLE];
   return [-Math.cos(degToRad(angle + 90)), -Math.sin(degToRad(angle + 90))];
}
export const hitboxStairExecutor: ICheckExecutor<IHitboxStairParams> = {
   id: hitboxStairDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(hitboxStairDefinition.id, context, params, signal, runLegacy);
   },
};
