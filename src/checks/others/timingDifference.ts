import { DifficultyRanking } from 'bsmap';
import { ICheckExecutor, ICheckResult, ILocationRef } from '../../types/checks/contracts';
import {
   timingDifferenceDefinition,
   type ITimingDifferenceParams,
} from './timingDifference.definition';

export const timingDifferenceExecutor: ICheckExecutor<ITimingDifferenceParams> = {
   id: timingDifferenceDefinition.id,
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
      const colorNotes = current.data.difficulty.colorNotes;
      for (const timing of current.swingAnalysis.container) {
         if (signal.aborted) return [];
         if (aboveTimes.has(timing.time)) continue;
         const note = timing.data[0];
         const index = colorNotes.indexOf(note as (typeof colorNotes)[number]);
         if (index < 0) throw new Error('Timing Difference could not resolve a swing note.');
         locations.push({ source: 'colorNote', index, beat: note.time });
      }
      return locations.length
         ? [
              {
                 id: 'timingDifference.timing-difference',
                 checkId: timingDifferenceDefinition.id,
                 code: 'timing-difference',
                 severity: 'info',
                 message: [{ type: 'text', text: 'Timing difference' }],
                 locations,
              },
           ]
         : [];
   },
};
