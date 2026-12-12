import { PosX, PosY } from 'bsmap';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { IObjectContainer, ObjectContainerType } from '../../beatmap/container';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor } from './transitionalNoteResults';
import type { IVisionBlockParams } from './checks.definition.ts';

const difficultyTimes: { [key: string]: { min: number; max: number } } = {
   Easy: { min: 0.025, max: 1.2 },
   Normal: { min: 0.05, max: 1 },
   Hard: { min: 0.08, max: 0.75 },
   Expert: { min: 0.1, max: 0.625 },
   ExpertPlus: { min: 0.1, max: 0.5 },
};

function checkVisionBlocks(
   args: ICheckArgs,
   params: IVisionBlockParams,
   signal: AbortSignal,
): NoteResult[] {
   const { timeProcessor, njs } = args.beatmap;
   let min = params.minTime;
   let max = params.maxTime;
   if (params.specific !== 'time') {
      const difficulty = args.beatmap.info.difficulty;
      if (!Object.hasOwn(difficultyTimes, difficulty))
         return [
            {
               kind: 'string',
               code: 'unknown-difficulty',
               severity: 'warning',
               label: 'Vision block timing unavailable',
               text: 'Select time-specific mode to check this difficulty.',
            },
         ];
      const timing = difficultyTimes[difficulty];
      min = timing.min;
      max = Math.min(timeProcessor.toRealTime(njs.hjd, false), timing.max);
   }
   let leftBlocker: number | undefined;
   let rightBlocker: number | undefined;
   const result: IObjectContainer['data'][] = [];
   for (const item of args.beatmap.noteContainer) {
      if (signal.aborted) return [];
      if (item.type === ObjectContainerType.ARC) continue;
      const { data } = item;
      const seconds = precalculated(data)[PrecalculateKey.SECOND_TIME];
      if (leftBlocker !== undefined) {
         const elapsed = seconds - leftBlocker;
         if (elapsed > max) leftBlocker = undefined;
         else if (elapsed >= min && elapsed <= max && data.posX < PosX.MIDDLE_RIGHT)
            result.push(data);
      }
      if (rightBlocker !== undefined) {
         const elapsed = seconds - rightBlocker;
         if (elapsed > max) rightBlocker = undefined;
         else if (elapsed >= min && elapsed <= max && data.posX > PosX.MIDDLE_LEFT)
            result.push(data);
      }
      if (data.posY !== PosY.MIDDLE) continue;
      if (data.posX === PosX.MIDDLE_LEFT) leftBlocker = seconds;
      if (data.posX === PosX.MIDDLE_RIGHT) rightBlocker = seconds;
   }
   return result.length
      ? [
           {
              severity: 'warning',
              code: 'vision-block',
              label:
                 params.specific === 'beatleader'
                    ? 'Potential vision block (heuristic)'
                    : 'Vision block',
              kind: 'time',
              values: result,
           },
        ]
      : [];
}

export const visionBlockExecutor = createNoteExecutor('visionBlock', checkVisionBlocks);

export { checkVisionBlocks as runLegacy };
