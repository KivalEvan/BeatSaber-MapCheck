import type { PreparedColorNote } from '../../beatmap/precalculate';
import { NoteColor, NoteDirection, wrapper } from 'bsmap';
import { ICheckArgs } from '../../types';
import { IObjectContainerColor, ObjectContainerType } from '../../beatmap/container';
import * as swing from 'bsmap/extensions/swing';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { isNotePointing, noteDistance } from '../../beatmap/objects';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import {
   hitboxReverseStairDefinition,
   type IHitboxReverseStairParams,
} from './hitboxReverseStair.definition';

const constant = 0.03414823529;
const minimumWindowNoteCount = 5000;

function checkLegacy(args: ICheckArgs, signal: AbortSignal) {
   const { timeProcessor, njs, noteContainer } = args.beatmap;

   const lastNote: { [key: number]: PreparedColorNote } = {};
   const swingNoteArray: { [key: number]: PreparedColorNote[] } = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };

   const result: wrapper.IWrapColorNote[] = [];
   for (let i = 0, len = noteContainer.length; i < len; i++) {
      if (signal.aborted) return [];
      if (noteContainer[i].type !== ObjectContainerType.COLOR) {
         continue;
      }
      const note = noteContainer[i] as IObjectContainerColor;
      if (lastNote[note.data.color]) {
         if (
            swing.next(
               note.data,
               lastNote[note.data.color],
               timeProcessor,
               swingNoteArray[note.data.color],
            )
         ) {
            swingNoteArray[note.data.color] = [];
         }
      }
      for (const other of swingNoteArray[(note.data.color + 1) % 2]) {
         if (signal.aborted) return [];
         if (other.direction !== NoteDirection.ANY) {
            if (
               !(
                  precalculated(note.data)[PrecalculateKey.SECOND_TIME] >
                  precalculated(other)[PrecalculateKey.SECOND_TIME] + 0.01
               )
            ) {
               continue;
            }
            // magic number 1.425 from saber length + good/bad hitbox
            if (
               njs.value <
                  1.425 /
                     (precalculated(note.data)[PrecalculateKey.SECOND_TIME] -
                        precalculated(other)[PrecalculateKey.SECOND_TIME] +
                        constant) &&
               noteDistance(note.data, other) <= 1.5 &&
               isNotePointing(note.data, other, 15)
            ) {
               result.push(other);
               break;
            }
         }
      }
      lastNote[note.data.color] = note.data;
      swingNoteArray[note.data.color].push(note.data);
   }
   return result;
}

function hasFiniteMonotonicSecondTimes(noteContainer: ICheckArgs['beatmap']['noteContainer']) {
   let previousTime = -Infinity;
   for (const note of noteContainer) {
      if (note.type !== ObjectContainerType.COLOR) continue;
      const secondTime = precalculated(note.data)[PrecalculateKey.SECOND_TIME];
      if (!Number.isFinite(secondTime) || secondTime < previousTime) return false;
      previousTime = secondTime;
   }
   return true;
}

function checkOptimized(args: ICheckArgs, signal: AbortSignal) {
   const { timeProcessor, njs, noteContainer } = args.beatmap;

   const lastNote: { [key: number]: PreparedColorNote } = {};
   const swingNoteArray: { [key: number]: PreparedColorNote[] } = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };
   const swingWindowStart: { [key: number]: number } = {
      [NoteColor.RED]: 0,
      [NoteColor.BLUE]: 0,
   };
   const result: wrapper.IWrapColorNote[] = [];
   for (let i = 0, len = noteContainer.length; i < len; i++) {
      if (signal.aborted) return [];
      if (noteContainer[i].type !== ObjectContainerType.COLOR) {
         continue;
      }
      const note = noteContainer[i] as IObjectContainerColor;
      if (lastNote[note.data.color]) {
         if (
            swing.next(
               note.data,
               lastNote[note.data.color],
               timeProcessor,
               swingNoteArray[note.data.color],
            )
         ) {
            swingNoteArray[note.data.color] = [];
            swingWindowStart[note.data.color] = 0;
         }
      }
      const otherColor = (note.data.color + 1) % 2;
      const otherNotes = swingNoteArray[otherColor];
      const currentSecondTime = precalculated(note.data)[PrecalculateKey.SECOND_TIME];
      if (otherNotes.length < 8) {
         for (const other of otherNotes) {
            if (signal.aborted) return [];
            if (other.direction !== NoteDirection.ANY) {
               if (
                  !(currentSecondTime > precalculated(other)[PrecalculateKey.SECOND_TIME] + 0.01)
               ) {
                  continue;
               }
               // magic number 1.425 from saber length + good/bad hitbox
               if (
                  njs.value <
                     1.425 /
                        (currentSecondTime -
                           precalculated(other)[PrecalculateKey.SECOND_TIME] +
                           constant) &&
                  noteDistance(note.data, other) <= 1.5 &&
                  isNotePointing(note.data, other, 15)
               ) {
                  result.push(other);
                  break;
               }
            }
         }
      } else {
         let windowStart = swingWindowStart[otherColor];
         while (windowStart < otherNotes.length) {
            if (signal.aborted) return [];
            const other = otherNotes[windowStart];
            if (other.direction === NoteDirection.ANY) {
               windowStart++;
               continue;
            }
            if (!(currentSecondTime > precalculated(other)[PrecalculateKey.SECOND_TIME] + 0.01)) {
               break;
            }
            if (
               !(
                  njs.value <
                  1.425 /
                     (currentSecondTime -
                        precalculated(other)[PrecalculateKey.SECOND_TIME] +
                        constant)
               )
            ) {
               windowStart++;
               continue;
            }
            break;
         }
         swingWindowStart[otherColor] = windowStart;
         for (let j = windowStart; j < otherNotes.length; j++) {
            const other = otherNotes[j];
            if (signal.aborted) return [];
            if (!(currentSecondTime > precalculated(other)[PrecalculateKey.SECOND_TIME] + 0.01)) {
               break;
            }
            if (other.direction !== NoteDirection.ANY) {
               // magic number 1.425 from saber length + good/bad hitbox
               if (
                  njs.value <
                     1.425 /
                        (currentSecondTime -
                           precalculated(other)[PrecalculateKey.SECOND_TIME] +
                           constant) &&
                  noteDistance(note.data, other) <= 1.5 &&
                  isNotePointing(note.data, other, 15)
               ) {
                  result.push(other);
                  break;
               }
            }
         }
      }
      lastNote[note.data.color] = note.data;
      swingNoteArray[note.data.color].push(note.data);
   }
   return result;
}

function check(args: ICheckArgs, signal: AbortSignal) {
   if (signal.aborted) return [];
   if (args.beatmap.noteContainer.length < minimumWindowNoteCount) {
      return checkLegacy(args, signal);
   }
   if (!hasFiniteMonotonicSecondTimes(args.beatmap.noteContainer)) {
      return checkLegacy(args, signal);
   }
   return checkOptimized(args, signal);
}

export function runLegacy(
   args: ICheckArgs,
   params: IHitboxReverseStairParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = check(args, signal);

   if (result.length) {
      return [
         {
            severity: 'rank',
            code: 'hitbox-reverse-staircase',
            label: 'Hitbox reverse staircase',
            kind: 'time',
            values: result,
         },
      ];
   }
   return [];
}
export const hitboxReverseStairExecutor: ICheckExecutor<IHitboxReverseStairParams> = {
   id: hitboxReverseStairDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(
         hitboxReverseStairDefinition.id,
         context,
         params,
         signal,
         runLegacy,
      );
   },
};
