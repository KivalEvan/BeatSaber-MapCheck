import { round } from 'bsmap';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import {
   NoteResult,
   createNoteExecutor,
   timedNoteResult,
   createTimedNoteExecutor,
} from './transitionalNoteResults.ts';
import {
   slowSliderDefinition,
   type ISlowSliderParams,
   varySwingDefinition,
} from './checks.definition.ts';
import type { IBeatmapContainer } from '../../beatmap/container.ts';

function checkSlowSlider(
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
export const slowSliderExecutor = createNoteExecutor(slowSliderDefinition, checkSlowSlider);

function checkVarySwingSpeed(difficulty: IBeatmapContainer, signal: AbortSignal) {
   const { swingAnalysis } = difficulty;
   const result = [];
   for (const n of swingAnalysis.container) {
      if (Math.abs(n.minSpeed - n.maxSpeed) > 0.001) result.push(n.data[0]);
   }
   return result;
}

export const varySwingExecutor = createTimedNoteExecutor(
   varySwingDefinition,
   'error',
   'varying-swing-speed',
   'Varying swing speed',
   (args, signal) => checkVarySwingSpeed(args.beatmap, signal),
);
