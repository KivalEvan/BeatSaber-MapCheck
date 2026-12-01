import { checkDirection } from 'bsmap/extensions/placement';
import { ICheckArgs } from '../../types';
import { collectSwingAngleNotes } from './swingAngleNotes';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import {
   doubleDirectionalDefinition,
   type IDoubleDirectionalParams,
} from './doubleDirectional.definition';

export function runLegacy(
   args: ICheckArgs,
   params: IDoubleDirectionalParams,
   signal: AbortSignal,
): NoteResult[] {
   const { timeProcessor, noteContainer } = args.beatmap;
   const result = collectSwingAngleNotes(
      noteContainer,
      timeProcessor,
      signal,
      (note, angle) => checkDirection(note, angle, 45, true),
      'double-directional',
   );

   return result.length
      ? [timedNoteResult('warning', 'double-directional', 'Double-directional', result)]
      : [];
}
export const doubleDirectionalExecutor = createNoteExecutor(doubleDirectionalDefinition, runLegacy);
