import { NoteColor, round } from 'bsmap';
import { ICheckArgs } from '../../types';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import {
   excessiveDoubleDefinition,
   type IExcessiveDoubleParams,
} from './excessiveDouble.definition';

export function runLegacy(
   args: ICheckArgs,
   params: IExcessiveDoubleParams,
   signal: AbortSignal,
): NoteResult[] {
   const blueSet = new Set<number>();
   const redSet = new Set<number>();

   for (let i = 0; i < args.beatmap.swingAnalysis.container.length; i++) {
      const note = args.beatmap.swingAnalysis.container[i].data[0];
      if (note.color === NoteColor.RED) {
         redSet.add(note.time);
      } else {
         blueSet.add(note.time);
      }
   }

   const max = Math.max(blueSet.size, redSet.size);
   const perc = blueSet.intersection(redSet).size / max;

   if (perc > params.threshold) {
      return [
         {
            kind: 'string',
            code: 'excessive-double',
            label: `Excessive double (${round(perc * 100, 1)}%)`,
            text: 'Too many is not ideal mapping practices',
            severity: 'warning',
         },
      ];
   }
   return [];
}
export const excessiveDoubleExecutor: ICheckExecutor<IExcessiveDoubleParams> = {
   id: excessiveDoubleDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(excessiveDoubleDefinition.id, context, params, signal, runLegacy);
   },
};
