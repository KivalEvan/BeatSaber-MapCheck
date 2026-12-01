import { round } from 'bsmap';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import type { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { mappedDurationDefinition, type IMappedDurationParams } from './mappedDuration.definition';

export const mappedDurationExecutor: ICheckExecutor<IMappedDurationParams> = {
   id: mappedDurationDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (context.target !== 'difficulty')
         throw new Error('Mapped Duration requires a difficulty beatmap.');
      let first = Infinity;
      let last = -Infinity;
      const difficulty = context.beatmap.orderedDifficulty;
      for (const note of difficulty.colorNotes) {
         if (signal.aborted) return [];
         const seconds = precalculated(note)[PrecalculateKey.SECOND_TIME];
         first = Math.min(first, seconds);
         last = Math.max(last, seconds);
      }
      for (const chain of difficulty.chains) {
         if (signal.aborted) return [];
         const seconds = precalculated(chain)[PrecalculateKey.SECOND_TIME];
         first = Math.min(first, seconds);
         last = Math.max(last, seconds);
         for (const link of precalculated(chain)[PrecalculateKey.CHAIN_LINKS]) {
            last = Math.max(last, precalculated(link)[PrecalculateKey.SECOND_TIME]);
         }
      }
      const duration = first === Infinity ? 0 : last - first;
      if (signal.aborted || duration >= params.min) return [];
      return [
         {
            id: 'mappedDuration.too-short',
            checkId: mappedDurationDefinition.id,
            code: 'too-short',
            severity: 'rank',
            message: [
               {
                  type: 'text',
                  text: `Mapped duration is ${round(duration, 3)}s; at least ${params.min}s is required.`,
               },
            ],
         },
      ];
   },
};
