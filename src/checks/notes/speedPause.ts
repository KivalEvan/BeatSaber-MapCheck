import { NoteColor } from 'bsmap';
import { nextNoteSwing } from '../../beatmap/noteSwing';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { PrecalculateKey, precalculated, type PreparedColorNote } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import type { ISpeedPauseParams } from './checks.definition.ts';

function checkSpeedPauses(
   args: ICheckArgs,
   params: ISpeedPauseParams,
   signal: AbortSignal,
): NoteResult[] {
   const { timeProcessor, orderedDifficulty } = args.beatmap;
   const swings: Record<number, PreparedColorNote[]> = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };
   const pauseStart: Record<number, PreparedColorNote | undefined> = {};
   const recoveryWindow = params.maxTime * 2;
   const pauseWindow = params.maxTime * 3;
   const result: PreparedColorNote[] = [];
   for (const note of orderedDifficulty.colorNotes) {
      if (signal.aborted) return [];
      const { color } = note;
      const swing = swings[color];
      const swingStart = swing[0];
      if (!swingStart || !nextNoteSwing(note, swingStart, timeProcessor, swing)) {
         swing.push(note);
         continue;
      }

      const startTime = precalculated(swingStart)[PrecalculateKey.SECOND_TIME];
      const gap = precalculated(note)[PrecalculateKey.SECOND_TIME] - startTime;
      if (gap <= recoveryWindow) {
         // A fast recovery only counts while both sabers have a pending pause.
         const paused = pauseStart[color];
         const otherColor = color === NoteColor.RED ? NoteColor.BLUE : NoteColor.RED;
         if (
            paused &&
            pauseStart[otherColor] &&
            startTime - precalculated(paused)[PrecalculateKey.SECOND_TIME] <= pauseWindow
         )
            result.push(swingStart);
         pauseStart[color] = undefined;
      } else {
         pauseStart[color] ??= swingStart;
      }
      swings[color] = [note];
   }
   return result.length ? [timedNoteResult('warning', 'speed-pause', 'Speed pause', result)] : [];
}

export const speedPauseExecutor = createNoteExecutor('speedPause', checkSpeedPauses);

export { checkSpeedPauses as runLegacy };
