import {
   degToRad,
   isInline,
   NoteColor,
   NoteDirection,
   NoteDirectionSpace,
   type TimeProcessor,
   type Vector2,
   vectorDistance,
} from 'bsmap';
import { isEndNote } from 'bsmap/extensions/placement';
import { type IObjectContainer, ObjectContainerType } from '../../beatmap/container.ts';
import { nextNoteSwing } from '../../beatmap/noteSwing.ts';
import { isNotePointing, noteDistance } from '../../beatmap/objects.ts';
import {
   type PreparedColorNote,
   PrecalculateKey,
   precalculated,
} from '../../beatmap/precalculate.ts';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { createTimedNoteExecutor } from './transitionalNoteResults.ts';

const SWING_REACH = 1.425; // Saber length plus the hitbox.
const REVERSE_STAIR_OFFSET_SECONDS = 0.03414823529;
const REVERSE_STAIR_GAP_SECONDS = 0.01;
const STAIR_OVERLAP_SECONDS = 0.15;
const DOUBLE_GAP_BEATS = 0.01;

function otherColor(color: number) {
   return color === NoteColor.RED ? NoteColor.BLUE : NoteColor.RED;
}

function withinReach(njs: number, elapsed: number, offsetSeconds = 0) {
   return njs < SWING_REACH / (elapsed + offsetSeconds);
}

function appendToSwing(
   swing: PreparedColorNote[],
   note: PreparedColorNote,
   timeProcessor: TimeProcessor,
): boolean {
   const previous = swing.at(-1);
   const startsSwing = !previous || nextNoteSwing(note, previous, timeProcessor, swing);
   if (startsSwing) swing.length = 0;
   swing.push(note);
   return startsSwing;
}

function checkInlineHitbox(args: ICheckArgs, signal: AbortSignal) {
   const { timeProcessor, njs, orderedDifficulty } = args.beatmap;
   const swings: Record<number, PreparedColorNote[]> = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };
   const result: PreparedColorNote[] = [];
   for (const note of orderedDifficulty.colorNotes) {
      if (signal.aborted) return [];
      appendToSwing(swings[note.color], note, timeProcessor);
      const time = precalculated(note)[PrecalculateKey.SECOND_TIME];
      for (const other of swings[otherColor(note.color)]) {
         if (signal.aborted) return [];
         const elapsed = time - precalculated(other)[PrecalculateKey.SECOND_TIME];
         if (withinReach(njs.value, elapsed) && isInline(note, other)) {
            result.push(note);
            break;
         }
      }
   }
   return result;
}

export const hitboxInlineExecutor = createTimedNoteExecutor(
   'hitboxInline',
   'rank',
   'hitbox-inline',
   'Hitbox inline',
   checkInlineHitbox,
);

function isDouble(notes: readonly PreparedColorNote[], index: number, signal: AbortSignal) {
   const note = notes[index];
   const cutoff = note.time + DOUBLE_GAP_BEATS;
   for (let i = index + 1; i < notes.length; i++) {
      if (signal.aborted || notes[i].time > cutoff) return false;
      if (notes[i].time < cutoff && notes[i].color !== note.color) return true;
   }
   return false;
}

interface StairHand {
   swing: PreparedColorNote[];
   direction: number;
   occupied: Vector2;
   swingGap?: number;
}

const UNPROJECTED = -999;
const gridSteps: Partial<Record<number, Readonly<Vector2>>> = NoteDirectionSpace;

function createStairHand(): StairHand {
   return { swing: [], direction: NoteDirection.ANY, occupied: [UNPROJECTED, UNPROJECTED] };
}

function projectStairHitbox(hand: StairHand, note: PreparedColorNote, startsSwing: boolean) {
   const dot = note.direction === NoteDirection.ANY;
   if (startsSwing || !dot) hand.direction = note.direction;
   if (startsSwing && dot) {
      hand.occupied[0] = UNPROJECTED;
      hand.occupied[1] = UNPROJECTED;
      return;
   }
   const [x, y] = precalculated(note)[PrecalculateKey.POSITION];
   if (dot) {
      // A trailing dot inherits the last grid direction. Extended directions have no grid step.
      const step = gridSteps[hand.direction];
      hand.occupied[0] = x + (step?.[0] ?? 0);
      hand.occupied[1] = y + (step?.[1] ?? 0);
   } else {
      const angle = degToRad(precalculated(note)[PrecalculateKey.ANGLE] + 90);
      hand.occupied[0] = x - Math.cos(angle);
      hand.occupied[1] = y - Math.sin(angle);
   }
}

function overlapsStairHitbox(note: PreparedColorNote, other: StairHand) {
   const blocker = other.swing.at(-1);
   if (!blocker || other.swingGap === undefined) return false;
   const elapsed =
      precalculated(note)[PrecalculateKey.SECOND_TIME] -
      precalculated(blocker)[PrecalculateKey.SECOND_TIME];
   return (
      elapsed !== 0 &&
      elapsed < Math.min(STAIR_OVERLAP_SECONDS, other.swingGap) &&
      vectorDistance(precalculated(note)[PrecalculateKey.POSITION], other.occupied) < 0.5
   );
}

function checkStaircaseHitbox(args: ICheckArgs, signal: AbortSignal) {
   const { timeProcessor, orderedDifficulty } = args.beatmap;
   const notes = orderedDifficulty.colorNotes;
   const hands: Record<number, StairHand> = {
      [NoteColor.RED]: createStairHand(),
      [NoteColor.BLUE]: createStairHand(),
   };
   const result: PreparedColorNote[] = [];
   for (let index = 0; index < notes.length; index++) {
      if (signal.aborted) return [];
      const note = notes[index];
      const hand = hands[note.color];
      const previous = hand.swing.at(-1);
      const startsSwing = !previous || nextNoteSwing(note, previous, timeProcessor, hand.swing);
      if (startsSwing && previous) {
         hand.swingGap =
            precalculated(note)[PrecalculateKey.SECOND_TIME] -
            precalculated(previous)[PrecalculateKey.SECOND_TIME];
         hand.swing.length = 0;
      }
      if (startsSwing || isEndNote(note, previous, hand.direction))
         projectStairHitbox(hand, note, startsSwing);
      if (
         previous &&
         overlapsStairHitbox(note, hands[otherColor(note.color)]) &&
         !isDouble(notes, index, signal)
      )
         result.push(note);
      hand.swing.push(note);
   }
   return result;
}

export const hitboxStairExecutor = createTimedNoteExecutor(
   'hitboxStair',
   'rank',
   'hitbox-staircase',
   'Hitbox staircase',
   checkStaircaseHitbox,
);

const MINIMUM_WINDOW_NOTE_COUNT = 5000;
const MINIMUM_SWING_WINDOW_LENGTH = 8;

interface ReverseStairHand {
   swing: PreparedColorNote[];
   windowStart: number;
}

function hasOrderedNoteTimes(objects: readonly IObjectContainer[]) {
   let previousTime = -Infinity;
   for (const object of objects) {
      if (object.type !== ObjectContainerType.COLOR) continue;
      const time = precalculated(object.data)[PrecalculateKey.SECOND_TIME];
      if (!Number.isFinite(time) || time < previousTime) return false;
      previousTime = time;
   }
   return true;
}

// Only ordered times let us permanently discard the unreachable prefix of a swing.
function advanceReverseWindow(
   hand: ReverseStairHand,
   time: number,
   njs: number,
   signal: AbortSignal,
) {
   while (hand.windowStart < hand.swing.length) {
      if (signal.aborted) return;
      const other = hand.swing[hand.windowStart];
      if (other.direction !== NoteDirection.ANY) {
         const otherTime = precalculated(other)[PrecalculateKey.SECOND_TIME];
         if (
            time <= otherTime + REVERSE_STAIR_GAP_SECONDS ||
            withinReach(njs, time - otherTime, REVERSE_STAIR_OFFSET_SECONDS)
         )
            break;
      }
      hand.windowStart++;
   }
}

function findReverseStairHit(
   note: PreparedColorNote,
   otherHand: ReverseStairHand,
   njs: number,
   useWindow: boolean,
   signal: AbortSignal,
): PreparedColorNote | undefined {
   const time = precalculated(note)[PrecalculateKey.SECOND_TIME];
   if (useWindow) advanceReverseWindow(otherHand, time, njs, signal);
   for (let index = otherHand.windowStart; index < otherHand.swing.length; index++) {
      if (signal.aborted) return;
      const other = otherHand.swing[index];
      if (other.direction === NoteDirection.ANY) continue;
      const otherTime = precalculated(other)[PrecalculateKey.SECOND_TIME];
      if (!(time > otherTime + REVERSE_STAIR_GAP_SECONDS)) {
         if (useWindow) break;
         continue;
      }
      if (
         withinReach(njs, time - otherTime, REVERSE_STAIR_OFFSET_SECONDS) &&
         noteDistance(note, other) <= 1.5 &&
         isNotePointing(note, other, 15)
      )
         return other;
   }
   return undefined;
}

function checkReverseStaircaseHitbox(args: ICheckArgs, signal: AbortSignal) {
   if (signal.aborted) return [];
   const { timeProcessor, njs, noteContainer } = args.beatmap;
   const orderedWindow =
      noteContainer.length >= MINIMUM_WINDOW_NOTE_COUNT && hasOrderedNoteTimes(noteContainer);
   const hands: Record<number, ReverseStairHand> = {
      [NoteColor.RED]: { swing: [], windowStart: 0 },
      [NoteColor.BLUE]: { swing: [], windowStart: 0 },
   };
   const result: PreparedColorNote[] = [];
   for (const object of noteContainer) {
      if (signal.aborted) return [];
      if (object.type !== ObjectContainerType.COLOR) continue;
      const note = object.data;
      const hand = hands[note.color];
      if (appendToSwing(hand.swing, note, timeProcessor)) hand.windowStart = 0;
      const other = hands[otherColor(note.color)];
      const useWindow = orderedWindow && other.swing.length >= MINIMUM_SWING_WINDOW_LENGTH;
      const hit = findReverseStairHit(note, other, njs.value, useWindow, signal);
      if (hit) result.push(hit);
   }
   return result;
}

export const hitboxReverseStairExecutor = createTimedNoteExecutor(
   'hitboxReverseStair',
   'rank',
   'hitbox-reverse-staircase',
   'Hitbox reverse staircase',
   checkReverseStaircaseHitbox,
);
