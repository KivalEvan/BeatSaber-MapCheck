import { round } from 'bsmap';
import { ICheckArgs } from '../../types';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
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
           {
              severity: 'warning',
              code: 'slow-slider',
              label: `Slow slider (>${round(params.minSpeed * 1000, 1)}ms)`,
              kind: 'time',
              values: result,
           },
        ]
      : [];
}
export const slowSliderExecutor: ICheckExecutor<ISlowSliderParams> = {
   id: slowSliderDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(slowSliderDefinition.id, context, params, signal, runLegacy);
   },
};
