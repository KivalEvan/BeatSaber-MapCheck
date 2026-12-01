import { isSlantedWindow, NoteColor, NoteDirection, wrapper } from 'bsmap';
import * as swing from 'bsmap/extensions/swing';
import { ICheckArgs } from '../../types';
import { ObjectContainerType } from '../../beatmap/container';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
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
         if (swing.next(note, lastNote[note.color], timeProcessor, swingNoteArray[note.color])) {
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

   if (result.length) {
      return [
         {
            severity: 'error',
            code: 'improper-window-snap',
            label: 'Improper window snap',
            kind: 'time',
            values: result,
         },
      ];
   }
   return [];
}
export const improperWindowExecutor: ICheckExecutor<IImproperWindowParams> = {
   id: improperWindowDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(improperWindowDefinition.id, context, params, signal, runLegacy);
   },
};
