import { NoteColor, wrapper } from 'bsmap';
import * as parity from 'bsmap/extensions/parity';
import * as swing from 'bsmap/extensions/swing';
import { ICheckArgs } from '../../types';
import { ObjectContainerType } from '../../beatmap/container';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { parityDefinition, type IParityParams } from './parity.definition';

export function runLegacy(
   args: ICheckArgs,
   params: IParityParams,
   signal: AbortSignal,
): NoteResult[] {
   const last: { [key: number]: wrapper.IWrapColorNote } = {};
   const swings: { [key: number]: wrapper.IWrapColorNote[] } = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };
   const bombs: { [key: number]: wrapper.IWrapBombNote[] } = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };
   const lastBombs: { [key: number]: wrapper.IWrapBombNote[] } = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };
   const checks: { [key: number]: parity.Parity<wrapper.IWrapColorNote, wrapper.IWrapBombNote> } = {
      [NoteColor.RED]: new parity.Parity(
         args.beatmap.data.difficulty.colorNotes,
         args.beatmap.data.difficulty.bombNotes,
         0,
         params.warningThres,
         params.errorThres,
         params.allowedRot,
      ),
      [NoteColor.BLUE]: new parity.Parity(
         args.beatmap.data.difficulty.colorNotes,
         args.beatmap.data.difficulty.bombNotes,
         1,
         params.warningThres,
         params.errorThres,
         params.allowedRot,
      ),
   };
   const warning: wrapper.IWrapColorNote[] = [];
   const error: wrapper.IWrapColorNote[] = [];
   const add = (color: number, status: string | undefined) => {
      if (status === 'warning') warning.push(swings[color][0]);
      if (status === 'error') error.push(swings[color][0]);
   };
   for (const item of args.beatmap.noteContainer) {
      if (signal.aborted) return [];
      if (item.type === ObjectContainerType.COLOR && last[item.data.color]) {
         if (
            swing.next(
               item.data,
               last[item.data.color],
               args.beatmap.timeProcessor,
               swings[item.data.color],
            )
         ) {
            add(
               item.data.color,
               checks[item.data.color].check(swings[item.data.color], lastBombs[item.data.color]),
            );
            checks[item.data.color].next(swings[item.data.color], lastBombs[item.data.color]);
            lastBombs[item.data.color] = bombs[item.data.color];
            bombs[item.data.color] = [];
            swings[item.data.color] = [];
         }
      }
      if (item.type === ObjectContainerType.BOMB) {
         bombs[NoteColor.RED].push(item.data);
         bombs[NoteColor.BLUE].push(item.data);
      }
      if (item.type === ObjectContainerType.COLOR) {
         last[item.data.color] = item.data;
         swings[item.data.color].push(item.data);
      }
   }
   for (let color = 0; color < 2; color++) {
      if (signal.aborted) return [];
      if (last[color]) add(color, checks[color].check(swings[color], bombs[color]));
   }
   const output: NoteResult[] = [];
   if (warning.length)
      output.push({
         severity: 'warning',
         code: 'parity-warning',
         label: 'Parity warning',
         kind: 'time',
         values: warning,
      });
   if (error.length)
      output.push({
         severity: 'error',
         code: 'parity-error',
         label: 'Parity error',
         kind: 'time',
         values: error,
      });
   return output;
}
export const parityExecutor: ICheckExecutor<IParityParams> = {
   id: parityDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(parityDefinition.id, context, params, signal, runLegacy);
   },
};
