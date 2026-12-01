import { ICheckArgs, IBeatmapContainer } from '../../types';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import { type IVarySwingParams, varySwingDefinition } from './varySwing.definition';

function check(difficulty: IBeatmapContainer, signal: AbortSignal) {
   const { swingAnalysis } = difficulty;
   const result = [];
   for (const n of swingAnalysis.container) {
      if (Math.abs(n.minSpeed - n.maxSpeed) > 0.001) result.push(n.data[0]);
   }
   return result;
}

export function runLegacy(
   args: ICheckArgs,
   params: IVarySwingParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = check(args.beatmap, signal);

   return result.length
      ? [timedNoteResult('error', 'varying-swing-speed', 'Varying swing speed', result)]
      : [];
}
export const varySwingExecutor = createNoteExecutor(varySwingDefinition, runLegacy);
