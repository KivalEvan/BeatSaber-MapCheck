import { NoteColor, round } from 'bsmap';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { NoteResult, createNoteExecutor } from './transitionalNoteResults';
import type { IExcessiveDoubleParams } from './checks.definition.ts';

function checkExcessiveDoubles(
   args: ICheckArgs,
   params: IExcessiveDoubleParams,
   _signal: AbortSignal,
): NoteResult[] {
   const blueBeats = new Set<number>();
   const redBeats = new Set<number>();
   for (const swing of args.beatmap.swingAnalysis.container) {
      const first = swing.data[0];
      const beats = first.color === NoteColor.RED ? redBeats : blueBeats;
      beats.add(first.time);
   }
   const busiestHand = Math.max(blueBeats.size, redBeats.size);
   if (!busiestHand) return [];
   const doubleRatio = blueBeats.intersection(redBeats).size / busiestHand;

   if (doubleRatio > params.threshold) {
      return [
         {
            kind: 'string',
            code: 'excessive-double',
            label: `Excessive double (${round(doubleRatio * 100, 1)}%)`,
            text: 'Too many is not ideal mapping practices',
            severity: 'warning',
         },
      ];
   }
   return [];
}

export const excessiveDoubleExecutor = createNoteExecutor('excessiveDouble', checkExcessiveDoubles);

export { checkExcessiveDoubles as runLegacy };
