import * as placement from 'bsmap/extensions/placement';
import {
   type PreparedColorNote,
   PrecalculateKey,
   precalculated,
} from '../../beatmap/precalculate.ts';
import {
   isInline,
   NoteColor,
   degToRad,
   NoteDirection,
   NoteDirectionSpace,
   Vector2,
   vectorDistance,
   wrapper,
} from 'bsmap';
import { nextNoteSwing } from '../../beatmap/noteSwing.ts';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { createTimedNoteExecutor } from './transitionalNoteResults.ts';
import {
   hitboxInlineDefinition,
   hitboxStairDefinition,
   hitboxReverseStairDefinition,
} from './checks.definition.ts';
import { ObjectContainerType } from '../../beatmap/container.ts';
import { isNotePointing, noteDistance } from '../../beatmap/objects.ts';

const constant = 0;

function checkInlineHitbox(args: ICheckArgs, signal: AbortSignal) {
   const { timeProcessor, njs } = args.beatmap;

   const lastNote: { [key: number]: PreparedColorNote } = {};
   const swingNoteArray: { [key: number]: PreparedColorNote[] } = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };

   const arr: PreparedColorNote[] = [];
   for (let i = 0, len = args.beatmap.orderedDifficulty.colorNotes.length; i < len; i++) {
      if (signal.aborted) return [];
      const note = args.beatmap.orderedDifficulty.colorNotes[i];
      if (lastNote[note.color]) {
         if (nextNoteSwing(note, lastNote[note.color], timeProcessor, swingNoteArray[note.color])) {
            swingNoteArray[note.color] = [];
         }
      }
      for (const other of swingNoteArray[(note.color + 1) % 2]) {
         if (signal.aborted) return [];
         // magic number 1.425 from saber length + good/bad hitbox
         // i wished i remembered what this was
         if (
            njs.value <
               1.425 /
                  (precalculated(note)[PrecalculateKey.SECOND_TIME] -
                     precalculated(other)[PrecalculateKey.SECOND_TIME] +
                     constant) &&
            isInline(note, other)
         ) {
            arr.push(note);
            break;
         }
      }
      lastNote[note.color] = note;
      swingNoteArray[note.color].push(note);
   }
   return arr;
}

export const hitboxInlineExecutor = createTimedNoteExecutor(
   hitboxInlineDefinition,
   'rank',
   'hitbox-inline',
   'Hitbox inline',
   checkInlineHitbox,
);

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

function checkStaircaseHitbox(args: ICheckArgs, signal: AbortSignal) {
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

function getOccupiedSpace(note: PreparedColorNote): Vector2 {
   const angle = degToRad(precalculated(note)[PrecalculateKey.ANGLE] + 90);
   return [-Math.cos(angle), -Math.sin(angle)];
}
export const hitboxStairExecutor = createTimedNoteExecutor(
   hitboxStairDefinition,
   'rank',
   'hitbox-staircase',
   'Hitbox staircase',
   checkStaircaseHitbox,
);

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

function checkReverseStaircaseHitbox(args: ICheckArgs, signal: AbortSignal) {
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

export const hitboxReverseStairExecutor = createTimedNoteExecutor(
   hitboxReverseStairDefinition,
   'rank',
   'hitbox-reverse-staircase',
   'Hitbox reverse staircase',
   checkReverseStaircaseHitbox,
);
