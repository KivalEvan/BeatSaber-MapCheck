import { ICheckArgs, IBeatmapContainer } from '../../types';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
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

   if (result.length) {
      return [
         {
            severity: 'error',
            code: 'varying-swing-speed',
            label: 'Varying swing speed',
            kind: 'time',
            values: result,
         },
      ];
   }
   return [];
}
export const varySwingExecutor: ICheckExecutor<IVarySwingParams> = {
   id: varySwingDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(varySwingDefinition.id, context, params, signal, runLegacy);
   },
};
