import { NoteColor, wrapper } from 'bsmap';
import { nextNoteSwing } from '../../beatmap/noteSwing';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { PrecalculateKey, precalculated, type PreparedColorNote } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import { speedPauseDefinition, type ISpeedPauseParams } from './checks.definition.ts';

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
   for (const note of args.beatmap.orderedDifficulty.colorNotes) {
      if (signal.aborted) return [];
      if (lastNote[note.color]) {
         if (
            nextNoteSwing(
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
   return result.length ? [timedNoteResult('warning', 'speed-pause', 'Speed pause', result)] : [];
}
export const speedPauseExecutor = createNoteExecutor(speedPauseDefinition, runLegacy);
