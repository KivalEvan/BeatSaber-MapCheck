import { isSlantedWindow, NoteColor, NoteDirection, wrapper } from 'bsmap';
import { nextNoteSwing } from '../../beatmap/noteSwing';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { ObjectContainerType } from '../../beatmap/container';
import { createTimedNoteExecutor } from './transitionalNoteResults';

function check(args: ICheckArgs, signal: AbortSignal) {
   const { timeProcessor, noteContainer } = args.beatmap;
   const swings: Record<number, wrapper.IWrapColorNote[]> = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };
   const result: wrapper.IWrapColorNote[] = [];
   for (const item of noteContainer) {
      if (signal.aborted) return [];
      if (item.type !== ObjectContainerType.COLOR) continue;
      const note = item.data;
      const swing = swings[note.color];
      const start = swing[0];
      if (start && nextNoteSwing(note, start, timeProcessor, swing)) {
         swings[note.color] = [note];
         continue;
      }
      if (
         start &&
         isSlantedWindow(note, start) &&
         note.time - start.time >= 0.001 &&
         note.direction === start.direction &&
         note.direction !== NoteDirection.ANY
      ) {
         result.push(start);
      }
      swing.push(note);
   }
   return result;
}

export const improperWindowExecutor = createTimedNoteExecutor(
   'improperWindow',
   'error',
   'improper-window-snap',
   'Improper window snap',
   check,
);
