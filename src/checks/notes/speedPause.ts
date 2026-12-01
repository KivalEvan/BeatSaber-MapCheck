import { NoteColor, wrapper } from 'bsmap';
import * as swing from 'bsmap/extensions/swing';
import { ICheckArgs } from '../../types';
import { PrecalculateKey, precalculated, type PreparedColorNote } from '../../beatmap/precalculate';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { speedPauseDefinition, type ISpeedPauseParams } from './speedPause.definition';

export function runLegacy(
   args: ICheckArgs,
   params: ISpeedPauseParams,
   signal: AbortSignal,
): NoteResult[] {
   const lastNote: { [key: number]: PreparedColorNote } = {};
   const lastNotePause: { [key: number]: PreparedColorNote } = {};
   const maybePause: { [key: number]: boolean } = {
      [NoteColor.RED]: false,
      [NoteColor.BLUE]: false,
   };
   const swingNotes: { [key: number]: PreparedColorNote[] } = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };
   const result: wrapper.IWrapColorNote[] = [];
   for (const note of args.beatmap.data.difficulty.colorNotes) {
      if (signal.aborted) return [];
      if (lastNote[note.color]) {
         if (
            swing.next(
               note,
               lastNote[note.color],
               args.beatmap.timeProcessor,
               swingNotes[note.color],
            )
         ) {
            if (
               precalculated(note)[PrecalculateKey.SECOND_TIME] -
                  precalculated(lastNote[note.color])[PrecalculateKey.SECOND_TIME] <=
               params.maxTime * 2
            ) {
               if (
                  maybePause[NoteColor.RED] &&
                  maybePause[NoteColor.BLUE] &&
                  precalculated(lastNote[note.color])[PrecalculateKey.SECOND_TIME] -
                     precalculated(lastNotePause[note.color])[PrecalculateKey.SECOND_TIME] <=
                     params.maxTime * 3
               )
                  result.push(lastNote[note.color]);
               maybePause[note.color] = false;
            } else if (!maybePause[note.color]) {
               maybePause[note.color] = true;
               lastNotePause[note.color] = lastNote[note.color];
            }
            swingNotes[note.color] = [];
            lastNote[note.color] = note;
         }
      } else lastNote[note.color] = note;
      swingNotes[note.color].push(note);
   }
   return result.length
      ? [
           {
              severity: 'warning',
              code: 'speed-pause',
              label: 'Speed pause',
              kind: 'time',
              values: result,
           },
        ]
      : [];
}
export const speedPauseExecutor: ICheckExecutor<ISpeedPauseParams> = {
   id: speedPauseDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(speedPauseDefinition.id, context, params, signal, runLegacy);
   },
};
