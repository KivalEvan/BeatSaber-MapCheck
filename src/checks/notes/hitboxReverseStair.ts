import type { PreparedColorNote } from '../../beatmap/precalculate';
import { NoteColor, NoteDirection } from 'bsmap';
import { ICheckArgs } from '../../types';
import { ObjectContainerType } from '../../beatmap/container';
import { nextNoteSwing } from '../../beatmap/noteSwing';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { isNotePointing, noteDistance } from '../../beatmap/objects';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import {
   hitboxReverseStairDefinition,
   type IHitboxReverseStairParams,
} from './hitboxReverseStair.definition';

const swingTimeOffset = 0.03414823529;
const swingReach = 1.425; // Saber length plus the hitbox.
const minimumWindowNoteCount = 5000;
const minimumSwingWindowLength = 8;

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

function withinReach(njs: number, time: number, otherTime: number): boolean {
   return njs < swingReach / (time - otherTime + swingTimeOffset);
}

function check(args: ICheckArgs, signal: AbortSignal) {
   if (signal.aborted) return [];
   const { timeProcessor, njs, noteContainer } = args.beatmap;
   const useWindow =
      noteContainer.length >= minimumWindowNoteCount &&
      hasFiniteMonotonicSecondTimes(noteContainer);

   const lastNote: { [key: number]: PreparedColorNote } = {};
   const swings: { [key: number]: PreparedColorNote[] } = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };
   const windowStarts = [0, 0];
   const result: PreparedColorNote[] = [];
   for (const object of noteContainer) {
      if (signal.aborted) return [];
      if (object.type !== ObjectContainerType.COLOR) continue;
      const note = object.data;
      const color = note.color;
      if (lastNote[color] && nextNoteSwing(note, lastNote[color], timeProcessor, swings[color])) {
         swings[color] = [];
         windowStarts[color] = 0;
      }
      const otherColor = (color + 1) % 2;
      const otherNotes = swings[otherColor];
      const currentTime = precalculated(note)[PrecalculateKey.SECOND_TIME];
      const useSwingWindow = useWindow && otherNotes.length >= minimumSwingWindowLength;
      let start = useSwingWindow ? windowStarts[otherColor] : 0;
      if (useSwingWindow) {
         while (start < otherNotes.length) {
            if (signal.aborted) return [];
            const other = otherNotes[start];
            if (other.direction !== NoteDirection.ANY) {
               const time = precalculated(other)[PrecalculateKey.SECOND_TIME];
               if (!(currentTime > time + 0.01) || withinReach(njs.value, currentTime, time)) break;
            }
            start++;
         }
         windowStarts[otherColor] = start;
      }
      for (let index = start; index < otherNotes.length; index++) {
         if (signal.aborted) return [];
         const other = otherNotes[index];
         if (!useSwingWindow && other.direction === NoteDirection.ANY) continue;
         const time = precalculated(other)[PrecalculateKey.SECOND_TIME];
         if (!(currentTime > time + 0.01)) {
            if (useSwingWindow) break;
            continue;
         }
         if (
            other.direction !== NoteDirection.ANY &&
            withinReach(njs.value, currentTime, time) &&
            noteDistance(note, other) <= 1.5 &&
            isNotePointing(note, other, 15)
         ) {
            result.push(other);
            break;
         }
      }
      lastNote[color] = note;
      swings[color].push(note);
   }
   return result;
}

export function runLegacy(
   args: ICheckArgs,
   params: IHitboxReverseStairParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = check(args, signal);

   return result.length
      ? [timedNoteResult('rank', 'hitbox-reverse-staircase', 'Hitbox reverse staircase', result)]
      : [];
}
export const hitboxReverseStairExecutor = createNoteExecutor(
   hitboxReverseStairDefinition,
   runLegacy,
);
