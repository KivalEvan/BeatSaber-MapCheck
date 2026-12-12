import {
   lowestDifferenceMod,
   NoteColor,
   NoteDirection,
   NoteDirectionAngle,
   resolveGridDistance,
} from 'bsmap';
import { nextNoteSwing } from '../../beatmap/noteSwing';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { ObjectContainerType } from '../../beatmap/container';
import { PrecalculateKey, precalculated, type PreparedColorNote } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import type { IShradoAngleParams } from './checks.definition.ts';

function isShrado(current: PreparedColorNote, previousAngle: number | undefined) {
   return (
      current.direction !== NoteDirection.ANY &&
      previousAngle !== undefined &&
      lowestDifferenceMod(
         NoteDirectionAngle[
            current.color === NoteColor.RED ? NoteDirection.DOWN_RIGHT : NoteDirection.DOWN_LEFT
         ],
         previousAngle,
         360,
      ) < 22.5 &&
      lowestDifferenceMod(
         NoteDirectionAngle[NoteDirection.UP],
         precalculated(current)[PrecalculateKey.ANGLE],
         360,
      ) < 11.25
   );
}

function isShradoCandidate(
   current: PreparedColorNote,
   previous: PreparedColorNote,
   previousAngle: number | undefined,
   params: IShradoAngleParams,
   firstNote: PreparedColorNote = current,
) {
   return (
      resolveGridDistance(firstNote, previous) >= params.distance &&
      isShrado(current, previousAngle) &&
      precalculated(firstNote)[PrecalculateKey.SECOND_TIME] -
         precalculated(previous)[PrecalculateKey.SECOND_TIME] <=
         params.maxTime
   );
}

interface ShradoHand {
   swing: PreparedColorNote[];
   angle?: number;
   pendingDot?: { first: PreparedColorNote; previous: PreparedColorNote | undefined };
}

function checkShradoAngles(
   args: ICheckArgs,
   params: IShradoAngleParams,
   signal: AbortSignal,
): NoteResult[] {
   const { noteContainer, timeProcessor } = args.beatmap;
   const hands: Record<number, ShradoHand> = {
      [NoteColor.RED]: { swing: [] },
      [NoteColor.BLUE]: { swing: [] },
   };
   const result: PreparedColorNote[] = [];
   for (const item of noteContainer) {
      if (signal.aborted) return [];
      if (item.type !== ObjectContainerType.COLOR) continue;
      const note = item.data;
      const hand = hands[note.color];
      const previous = hand.swing.at(-1);
      if (!previous || nextNoteSwing(note, previous, timeProcessor, hand.swing)) {
         // A swing made entirely of dots reverses the last known direction.
         if (hand.pendingDot && hand.angle !== undefined) hand.angle = (hand.angle + 180) % 360;
         hand.swing = [note];
         if (note.direction === NoteDirection.ANY) {
            hand.pendingDot = { first: note, previous };
            continue;
         }
         if (previous && isShradoCandidate(note, previous, hand.angle, params)) result.push(note);
      } else {
         hand.swing.push(note);
         if (note.direction === NoteDirection.ANY) continue;
         // The first dot supplies the position and time, the first arrow supplies the angle.
         const dot = hand.pendingDot;
         if (dot?.previous && isShradoCandidate(note, dot.previous, hand.angle, params, dot.first))
            result.push(dot.first);
      }
      hand.pendingDot = undefined;
      hand.angle = precalculated(note)[PrecalculateKey.ANGLE];
   }
   return result.length ? [timedNoteResult('warning', 'shrado-angle', 'Shrado angle', result)] : [];
}

export const shradoAngleExecutor = createNoteExecutor('shradoAngle', checkShradoAngles);

export { checkShradoAngles as runLegacy };
