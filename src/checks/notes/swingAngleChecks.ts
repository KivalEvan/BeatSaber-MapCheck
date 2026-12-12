import {
   lowestDifferenceMod,
   NoteColor,
   NoteDirection,
   NoteDirectionAngle,
   PosX,
   PosY,
} from 'bsmap';
import { checkDirection } from 'bsmap/extensions/placement';
import { ObjectContainerType, type IObjectContainer } from '../../beatmap/container.ts';
import {
   PrecalculateKey,
   precalculated,
   type PreparedBombNote,
   type PreparedColorNote,
} from '../../beatmap/precalculate.ts';
import { nextNoteSwing } from '../../beatmap/noteSwing.ts';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import {
   type NoteResult,
   createNoteExecutor,
   createTimedNoteExecutor,
   timedNoteResult,
} from './transitionalNoteResults.ts';
import type { IInlineAngleParams } from './checks.definition.ts';

interface AngleHand {
   swing: PreparedColorNote[];
   angle: number;
   pendingDot?: PreparedColorNote;
}

interface AngleRule {
   kind: 'inline' | 'double-directional';
   advance?(entry: IObjectContainer, index: number): void;
   matches(note: PreparedColorNote, previousAngle: number): boolean;
}

function applyBombReset(hands: Record<number, AngleHand>, { posX, posY }: PreparedBombNote) {
   if (posY !== PosY.BOTTOM && posY !== PosY.TOP) return;
   if (posX !== PosX.MIDDLE_LEFT && posX !== PosX.MIDDLE_RIGHT) return;
   const hand = hands[posX === PosX.MIDDLE_LEFT ? NoteColor.RED : NoteColor.BLUE];
   hand.angle = NoteDirectionAngle[posY === PosY.BOTTOM ? NoteDirection.UP : NoteDirection.DOWN];
   hand.pendingDot = undefined;
}

function collectSwingAngleNotes(
   { beatmap }: ICheckArgs,
   signal: AbortSignal,
   rule: AngleRule,
): PreparedColorNote[] {
   const { noteContainer, timeProcessor } = beatmap;
   const hands: Record<number, AngleHand> = {
      [NoteColor.RED]: { swing: [], angle: 0 },
      [NoteColor.BLUE]: { swing: [], angle: 0 },
   };
   const result: PreparedColorNote[] = [];
   for (let index = 0; index < noteContainer.length; index++) {
      if (signal.aborted) return [];
      const entry = noteContainer[index];
      // The inline window advances on every object, even when it cannot be a match.
      rule.advance?.(entry, index);
      if (entry.type === ObjectContainerType.BOMB) {
         applyBombReset(hands, entry.data);
         continue;
      }
      if (entry.type !== ObjectContainerType.COLOR) continue;

      const note = entry.data;
      const hand = hands[note.color];
      const previous = hand.swing.at(-1);
      if (!previous) {
         hand.angle = precalculated(note)[PrecalculateKey.ANGLE];
      } else if (nextNoteSwing(note, previous, timeProcessor, hand.swing)) {
         if (hand.pendingDot) hand.angle = (hand.angle + 180) % 360;
         if (rule.matches(note, hand.angle)) result.push(note);
         hand.swing.length = 0;
         hand.pendingDot = note.direction === NoteDirection.ANY ? note : undefined;
         if (!hand.pendingDot) hand.angle = precalculated(note)[PrecalculateKey.ANGLE];
      } else if (note.direction !== NoteDirection.ANY) {
         // Inline reports the dot and can look past a nonmatching arrow.
         // Double-directional resolves on the first arrow and reports that arrow.
         if (hand.pendingDot) {
            const matched = rule.matches(note, hand.angle);
            if (matched) result.push(rule.kind === 'inline' ? hand.pendingDot : note);
            if (matched || rule.kind === 'double-directional') hand.pendingDot = undefined;
         }
         hand.angle = precalculated(note)[PrecalculateKey.ANGLE];
      }
      hand.swing.push(note);
   }
   return result;
}

const doubleDirectionalRule: AngleRule = {
   kind: 'double-directional',
   matches(note, angle) {
      return checkDirection(note, angle, 45, true);
   },
};

export const doubleDirectionalExecutor = createTimedNoteExecutor(
   'doubleDirectional',
   'warning',
   'double-directional',
   'Double-directional',
   (args, signal) => collectSwingAngleNotes(args, signal, doubleDirectionalRule),
);

const INLINE_DISTANCE = 0.25;
const SHARP_ANGLE_DEGREES = 90;

function hasOrderedTimes(objects: readonly IObjectContainer[]) {
   let previousTime = -Infinity;
   for (const { data } of objects) {
      const time = precalculated(data)[PrecalculateKey.SECOND_TIME];
      if (!Number.isFinite(time) || time < previousTime) return false;
      previousTime = time;
   }
   return true;
}

function createInlineRule(
   objects: readonly IObjectContainer[],
   maxTime: number,
   signal: AbortSignal,
): AngleRule {
   const ordered = hasOrderedTimes(objects);
   let start = 0;
   let startTime =
      ordered && objects.length ? precalculated(objects[0].data)[PrecalculateKey.SECOND_TIME] : 0;
   let time = 0;
   return {
      kind: 'inline',
      advance(entry, index) {
         time = precalculated(entry.data)[PrecalculateKey.SECOND_TIME];
         if (!ordered) {
            // Permissive timing can move backwards. Keep the original fixed-window resets.
            if (startTime + maxTime < time) {
               startTime = time;
               start = index;
            }
            return;
         }
         while (start < index && time - startTime > maxTime) {
            start++;
            startTime = precalculated(objects[start].data)[PrecalculateKey.SECOND_TIME];
         }
      },
      matches(note, previousAngle) {
         if (note.direction === NoteDirection.ANY) return false;
         const angle = precalculated(note)[PrecalculateKey.ANGLE];
         if (!(lowestDifferenceMod(angle, previousAngle, 360) <= SHARP_ANGLE_DEGREES)) return false;
         const [x, y] = precalculated(note)[PrecalculateKey.POSITION];
         for (let index = start; index < objects.length; index++) {
            const other = objects[index];
            const otherTime = precalculated(other.data)[PrecalculateKey.SECOND_TIME];
            if (signal.aborted || !(otherTime < time)) break;
            if (other.type !== ObjectContainerType.COLOR || !(time - otherTime <= maxTime))
               continue;
            const [otherX, otherY] = precalculated(other.data)[PrecalculateKey.POSITION];
            const dx = otherX - x;
            const dy = otherY - y;
            if (Math.abs(dx) >= INLINE_DISTANCE || Math.abs(dy) >= INLINE_DISTANCE) continue;
            if (Math.sqrt(dx * dx + dy * dy) < INLINE_DISTANCE) return true;
         }
         return false;
      },
   };
}

function checkInlineAngle(
   args: ICheckArgs,
   params: IInlineAngleParams,
   signal: AbortSignal,
): NoteResult[] {
   if (signal.aborted) return [];
   const rule = createInlineRule(args.beatmap.noteContainer, params.maxTime, signal);
   const result = collectSwingAngleNotes(args, signal, rule);
   return result.length
      ? [timedNoteResult('warning', 'inline-sharp-angle', 'Inline sharp angle', result)]
      : [];
}

export const inlineAngleExecutor = createNoteExecutor('inlineAngle', checkInlineAngle);
