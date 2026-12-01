import {
   lowestDifferenceMod,
   NoteColor,
   NoteDirection,
   NoteDirectionAngle,
   resolveGridDistance,
   wrapper,
} from 'bsmap';
import * as swing from 'bsmap/extensions/swing';
import { ICheckArgs } from '../../types';
import { ObjectContainerType } from '../../beatmap/container';
import { PrecalculateKey, precalculated, type PreparedColorNote } from '../../beatmap/precalculate';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { shradoAngleDefinition, type IShradoAngleParams } from './shradoAngle.definition';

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

export function runLegacy(
   args: ICheckArgs,
   params: IShradoAngleParams,
   signal: AbortSignal,
): NoteResult[] {
   const last: { [key: number]: PreparedColorNote } = {};
   const angle: { [key: number]: number | undefined } = {};
   const dot: {
      [key: number]: {
         first: PreparedColorNote;
         previous: PreparedColorNote | undefined;
      } | null;
   } = {};
   const swings: { [key: number]: PreparedColorNote[] } = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };
   const result: wrapper.IWrapColorNote[] = [];
   for (const container of args.beatmap.noteContainer) {
      if (signal.aborted) return [];
      if (container.type !== ObjectContainerType.COLOR) continue;
      const note = container.data;
      if (last[note.color]) {
         if (swing.next(note, last[note.color], args.beatmap.timeProcessor, swings[note.color])) {
            if (dot[note.color]) {
               dot[note.color] = null;
               // An unresolved dot swing reverses the last known swing direction.
               const previousAngle = angle[note.color];
               if (previousAngle !== undefined) angle[note.color] = (previousAngle + 180) % 360;
            }
            if (isShradoCandidate(note, last[note.color], angle[note.color], params))
               result.push(note);
            if (note.direction === NoteDirection.ANY)
               dot[note.color] = { first: note, previous: last[note.color] };
            else angle[note.color] = precalculated(note)[PrecalculateKey.ANGLE];
            swings[note.color] = [];
         } else {
            const pendingDot = dot[note.color];
            // The first dot defines the transition; the resolving arrow supplies its angle.
            if (
               pendingDot?.previous &&
               isShradoCandidate(
                  note,
                  pendingDot.previous,
                  angle[note.color],
                  params,
                  pendingDot.first,
               )
            ) {
               result.push(pendingDot.first);
            }
            if (note.direction !== NoteDirection.ANY) {
               // The first arrow resolves a dot-led swing, even when it is not a shrado.
               dot[note.color] = null;
               angle[note.color] = precalculated(note)[PrecalculateKey.ANGLE];
            }
         }
      } else if (note.direction === NoteDirection.ANY)
         dot[note.color] = { first: note, previous: undefined };
      else angle[note.color] = precalculated(note)[PrecalculateKey.ANGLE];
      last[note.color] = note;
      swings[note.color].push(note);
   }
   return result.length
      ? [
           {
              severity: 'warning',
              code: 'shrado-angle',
              label: 'Shrado angle',
              kind: 'time',
              values: result,
           },
        ]
      : [];
}
export const shradoAngleExecutor: ICheckExecutor<IShradoAngleParams> = {
   id: shradoAngleDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(shradoAngleDefinition.id, context, params, signal, runLegacy);
   },
};
