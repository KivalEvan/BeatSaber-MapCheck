import { DifficultyRanking } from 'bsmap';
import { noteLocation } from '../notes/transitionalNoteResults';
import { ICheckExecutor, ICheckResult, ILocationRef } from '../../types/checks/contracts';
import type { ITimingDifferenceParams } from './checks.definition.ts';

export const timingDifferenceExecutor: ICheckExecutor<ITimingDifferenceParams> = {
   id: 'timingDifference',
   run(context, _params, signal): ICheckResult[] {
      if (context.target !== 'difficulty')
         throw new Error('Timing Difference requires a difficulty beatmap.');
      const current = context.beatmap;
      const sets = [];
      for (const difficulty of context.info.difficulties) {
         if (signal.aborted) return [];
         if (difficulty.characteristic === current.info.characteristic) sets.push(difficulty);
      }
      sets.sort((a, b) => DifficultyRanking[a.difficulty] - DifficultyRanking[b.difficulty]);
      let aboveDifficulty: (typeof sets)[number] | undefined;
      for (const difficulty of sets) {
         if (signal.aborted) return [];
         if (
            DifficultyRanking[difficulty.difficulty] > DifficultyRanking[current.info.difficulty]
         ) {
            aboveDifficulty = difficulty;
            break;
         }
      }
      if (!aboveDifficulty) return [];
      let above: (typeof context.allDifficulties)[number] | undefined;
      for (const beatmap of context.allDifficulties) {
         if (signal.aborted) return [];
         if (
            beatmap.info.characteristic === aboveDifficulty.characteristic &&
            beatmap.info.difficulty === aboveDifficulty.difficulty
         ) {
            above = beatmap;
            break;
         }
      }
      if (!above) return [];

      const aboveTimes = new Set<number>();
      for (const timing of above.swingAnalysis.container) {
         if (signal.aborted) return [];
         aboveTimes.add(timing.time);
      }
      const locations: ILocationRef[] = [];
      for (const timing of current.swingAnalysis.container) {
         if (signal.aborted) return [];
         if (aboveTimes.has(timing.time)) continue;
         locations.push(noteLocation(context, timing.data[0]));
      }
      return locations.length
         ? [
              {
                 id: 'timingDifference.timing-difference',
                 checkId: timingDifferenceExecutor.id,
                 code: 'timing-difference',
                 severity: 'info',
                 message: [{ type: 'text', text: 'Timing difference' }],
                 locations,
              },
           ]
         : [];
   },
};
