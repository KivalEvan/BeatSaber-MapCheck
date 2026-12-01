import { isSlantedWindow, NoteColor, NoteDirection, wrapper } from 'bsmap';
import { nextNoteSwing } from '../../beatmap/noteSwing';
import { ICheckArgs } from '../../types';
import { ObjectContainerType } from '../../beatmap/container';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import { improperWindowDefinition, type IImproperWindowParams } from './improperWindow.definition';

function check(args: ICheckArgs, signal: AbortSignal) {
   const { timeProcessor, noteContainer } = args.beatmap;
   const lastNote: { [key: number]: wrapper.IWrapColorNote } = {};
   const swingNoteArray: { [key: number]: wrapper.IWrapColorNote[] } = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };

   const result: wrapper.IWrapColorNote[] = [];
   for (let i = 0, len = noteContainer.length; i < len; i++) {
      if (signal.aborted) return [];
      if (noteContainer[i].type !== ObjectContainerType.COLOR) {
         continue;
      }
      const note = noteContainer[i].data as wrapper.IWrapColorNote;
      if (lastNote[note.color]) {
         if (nextNoteSwing(note, lastNote[note.color], timeProcessor, swingNoteArray[note.color])) {
            lastNote[note.color] = note;
            swingNoteArray[note.color] = [];
         } else if (
            isSlantedWindow(note, lastNote[note.color]) &&
            note.time - lastNote[note.color].time >= 0.001 &&
            note.direction === lastNote[note.color].direction &&
            note.direction !== NoteDirection.ANY &&
            lastNote[note.color].direction !== NoteDirection.ANY
         ) {
            result.push(lastNote[note.color]);
         }
      } else {
         lastNote[note.color] = note;
      }
      swingNoteArray[note.color].push(note);
   }
   return result;
}

export function runLegacy(
   args: ICheckArgs,
   params: IImproperWindowParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = check(args, signal);

   return result.length
      ? [timedNoteResult('error', 'improper-window-snap', 'Improper window snap', result)]
      : [];
}
export const improperWindowExecutor = createNoteExecutor(improperWindowDefinition, runLegacy);
