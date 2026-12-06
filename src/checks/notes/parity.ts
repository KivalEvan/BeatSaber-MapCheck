import { NoteColor, PosX, wrapper } from 'bsmap';
import * as parity from 'bsmap/extensions/parity';
import { nextNoteSwing } from '../../beatmap/noteSwing';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { ObjectContainerType } from '../../beatmap/container';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import { parityDefinition, type IParityParams } from './checks.definition.ts';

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
   const bombNotes = args.beatmap.orderedDifficulty.bombNotes;
   const checks: { [key: number]: parity.Parity<wrapper.IWrapColorNote, wrapper.IWrapBombNote> } = {
      [NoteColor.RED]: new parity.Parity(
         args.beatmap.orderedDifficulty.colorNotes,
         bombNotes.filter(({ posX }) => posX === PosX.MIDDLE_LEFT),
         0,
         params.warningThres,
         params.errorThres,
         params.allowedRot,
      ),
      [NoteColor.BLUE]: new parity.Parity(
         args.beatmap.orderedDifficulty.colorNotes,
         bombNotes.filter(({ posX }) => posX === PosX.MIDDLE_RIGHT),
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
   // Same-beat bombs follow color notes in the container. The analyzer applies its reset cutoff.
   const getSwingBombs = (color: number) =>
      bombs[color].length ? lastBombs[color].concat(bombs[color]) : lastBombs[color];
   for (const item of args.beatmap.noteContainer) {
      if (signal.aborted) return [];
      if (item.type === ObjectContainerType.COLOR && last[item.data.color]) {
         if (
            nextNoteSwing(
               item.data,
               last[item.data.color],
               args.beatmap.timeProcessor,
               swings[item.data.color],
            )
         ) {
            const color = item.data.color;
            const swingBombs = getSwingBombs(color);
            add(color, checks[color].check(swings[color], swingBombs));
            checks[color].next(swings[color], swingBombs);
            lastBombs[color] = bombs[color];
            bombs[color] = [];
            swings[color] = [];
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
      if (last[color]) {
         add(color, checks[color].check(swings[color], getSwingBombs(color)));
      }
   }
   const output: NoteResult[] = [];
   if (warning.length)
      output.push(timedNoteResult('warning', 'parity-warning', 'Parity warning', warning));
   if (error.length) output.push(timedNoteResult('error', 'parity-error', 'Parity error', error));
   return output;
}
export const parityExecutor = createNoteExecutor(parityDefinition, runLegacy);
