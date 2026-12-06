import { PosX, PosY } from 'bsmap';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { IObjectContainer, ObjectContainerType } from '../../beatmap/container';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor } from './transitionalNoteResults';
import { type IVisionBlockParams, visionBlockDefinition } from './checks.definition.ts';

const difficultyTimes: { [key: string]: { min: number; max: number } } = {
   Easy: { min: 0.025, max: 1.2 },
   Normal: { min: 0.05, max: 1 },
   Hard: { min: 0.08, max: 0.75 },
   Expert: { min: 0.1, max: 0.625 },
   ExpertPlus: { min: 0.1, max: 0.5 },
};
export function runLegacy(
   args: ICheckArgs,
   params: IVisionBlockParams,
   signal: AbortSignal,
): NoteResult[] {
   const { timeProcessor, njs } = args.beatmap;
   const notes = args.beatmap.noteContainer.filter((item) => item.type !== ObjectContainerType.ARC);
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
   let left: IObjectContainer | null = null;
   let right: IObjectContainer | null = null;
   const result: IObjectContainer[] = [];
   for (const note of notes) {
      if (signal.aborted) return [];
      if (left) {
         const delta =
            precalculated(note.data)[PrecalculateKey.SECOND_TIME] -
            precalculated(left.data)[PrecalculateKey.SECOND_TIME];
         if (delta >= min && delta <= max) {
            if (note.data.posX < PosX.MIDDLE_RIGHT) result.push(note);
         } else if (delta > max) left = null;
      }
      if (right) {
         const delta =
            precalculated(note.data)[PrecalculateKey.SECOND_TIME] -
            precalculated(right.data)[PrecalculateKey.SECOND_TIME];
         if (delta >= min && delta <= max) {
            if (note.data.posX > PosX.MIDDLE_LEFT) result.push(note);
         } else if (delta > max) right = null;
      }
      if (note.data.posY === PosY.MIDDLE && note.data.posX === PosX.MIDDLE_LEFT) left = note;
      if (note.data.posY === PosY.MIDDLE && note.data.posX === PosX.MIDDLE_RIGHT) right = note;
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
              values: result.map((item) => item.data),
           },
        ]
      : [];
}
export const visionBlockExecutor = createNoteExecutor(visionBlockDefinition, runLegacy);
