import { IBeatmapContainer } from '../../types';
import { createTimedNoteExecutor } from './transitionalNoteResults';
import { varySwingDefinition } from './varySwing.definition';

function check(difficulty: IBeatmapContainer, signal: AbortSignal) {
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
   (args, signal) => check(args.beatmap, signal),
);
