import { round } from 'bsmap';
import { ICheckArgs } from '../../types';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import { slowSliderDefinition, type ISlowSliderParams } from './slowSlider.definition';

export function runLegacy(
   args: ICheckArgs,
   params: ISlowSliderParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = [];
   for (const swing of args.beatmap.swingAnalysis.container) {
      if (signal.aborted) return [];
      if (swing.maxSpeed > params.minSpeed || swing.minSpeed > params.minSpeed)
         result.push(swing.data[0]);
   }
   return result.length
      ? [
           timedNoteResult(
              'warning',
              'slow-slider',
              `Slow slider (>${round(params.minSpeed * 1000, 1)}ms)`,
              result,
           ),
        ]
      : [];
}
export const slowSliderExecutor = createNoteExecutor(slowSliderDefinition, runLegacy);
