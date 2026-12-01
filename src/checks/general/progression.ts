import { DifficultyRename, round } from 'bsmap';
import * as swing from 'bsmap/extensions/swing';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { progressionDefinition, type IProgressionParams } from './progression.definition';
import { textCheckResult } from '../textCheckResult';

export const progressionExecutor: ICheckExecutor<IProgressionParams> = {
   id: progressionDefinition.id,
   run(context, params, signal): ICheckResult[] {
      const audioDuration = context.audioDuration;
      if (signal.aborted || !audioDuration) return [];

      const standardSpsAry = [] as (typeof context.allDifficulties)[number]['swingAnalysis'][];
      for (const beatmap of context.allDifficulties) {
         if (signal.aborted) return [];
         if (beatmap.info.characteristic !== 'Standard') continue;
         const analysis = beatmap.swingAnalysis;
         if (params[analysis.difficulty] && analysis.total.total > 0) standardSpsAry.push(analysis);
      }
      standardSpsAry.sort((a, b) => b.total.perSecond - a.total.perSecond);
      if (!standardSpsAry.length || signal.aborted) return [];

      const targetMinSps = Math.max(
         audioDuration < 120 ? 3.2 : audioDuration < 240 ? 4.2 : 5.2,
         round(swing.getSpsHighest(standardSpsAry) * 0.4, 2),
      );
      const results: ICheckResult[] = [];
      if (audioDuration < 360 && swing.getSpsLowest(standardSpsAry) > targetMinSps) {
         results.push(
            textCheckResult(progressionDefinition.id, 'minimum-sps', 'rank', [
               `Minimum SPS not met (<${targetMinSps})`,
               `lowest SPS is ${round(swing.getSpsLowest(standardSpsAry), 2)}, ${round(
                  swing.calcSpsTotalPercDrop(standardSpsAry),
                  2,
               )}% drop from highest SPS (${round(swing.getSpsHighest(standardSpsAry), 2)})`,
            ]),
         );
      }
      if (signal.aborted) return [];

      const progMax = swing.getProgressionMax(standardSpsAry, targetMinSps);
      const progMin = swing.getProgressionMin(standardSpsAry, targetMinSps);
      if (progMax && audioDuration < 360) {
         results.push(
            textCheckResult(progressionDefinition.id, 'maximum-drop', 'rank', [
               'Violates progression',
               `${DifficultyRename[progMax.result.difficulty]} exceeded 40% SPS drop, ${round(
                  progMax.result.total.perSecond,
                  2,
               )} from ${round(progMax.comparedTo?.total?.perSecond || 0, 2)} ${
                  DifficultyRename[progMax.comparedTo!.difficulty]
               }, acceptable range (${round(
                  (progMax.comparedTo?.total?.perSecond || 0) * 0.6,
                  2,
               )}-${round((progMax.comparedTo?.total.perSecond || 0) * 0.9, 2)})`,
            ]),
         );
      }
      if (signal.aborted) return [];
      if (progMin && audioDuration < 360) {
         results.push(
            textCheckResult(progressionDefinition.id, 'minimum-drop', 'rank', [
               'Violates progression',
               `${DifficultyRename[progMin.result.difficulty]} has less than 10% SPS drop, ${round(
                  progMin.result.total.perSecond,
                  2,
               )} from ${round(progMin.comparedTo?.total.perSecond || 0, 2)} ${
                  DifficultyRename[progMin.comparedTo!.difficulty]
               }, acceptable range (${round(
                  (progMin.comparedTo?.total?.perSecond || 0) * 0.6,
                  2,
               )}-${round((progMin.comparedTo?.total.perSecond || 0) * 0.9, 2)})`,
            ]),
         );
      }
      return results;
   },
};
