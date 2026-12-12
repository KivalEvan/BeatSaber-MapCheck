import { DifficultyRename, round } from 'bsmap';
import type { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import type { IProgressionParams } from './checks.definition.ts';
import { textCheckResult } from '../textCheckResult';

const SPS_TOLERANCE = 1e-9;

function result(
   code: string,
   text: string,
   detail: string,
   severity: 'rank' | 'warning' = 'rank',
): ICheckResult {
   return textCheckResult(progressionExecutor.id, code, severity, [text, detail]);
}

export const progressionExecutor: ICheckExecutor<IProgressionParams> = {
   id: 'progression',
   run(context, params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      const difficulties = context.allDifficulties.filter(
         (beatmap) =>
            beatmap.info.characteristic === 'Standard' &&
            params[beatmap.info.difficulty] &&
            beatmap.swingAnalysis.total.total > 0,
      );
      if (
         difficulties.some(
            ({ playableRange }) => !playableRange || playableRange.last <= playableRange.first,
         )
      )
         return [
            result(
               'unavailable-sps',
               'Difficulty progression needs measurable swing rates',
               'A selected difficulty has no positive playable time span.',
               'warning',
            ),
         ];
      const analyses = difficulties
         .map((beatmap) => beatmap.swingAnalysis)
         .sort((a, b) => b.total.perSecond - a.total.perSecond);
      if (!analyses.length) return [];
      const songDuration = params.songDuration || context.audioDuration;
      if (!songDuration)
         return [
            result(
               'unknown-duration',
               'Difficulty progression needs the song length',
               'Load the audio or enter the official song length in the progression settings.',
               'warning',
            ),
         ];
      const results: ICheckResult[] = params.songDuration
         ? []
         : [
              result(
                 'estimated-song-length',
                 'Progression uses the audio file length',
                 'Enter the official song length in the progression settings when added silence or padding changes the length category.',
                 'warning',
              ),
           ];
      if (songDuration >= 360) return results;
      const highestSps = analyses[0].total.perSecond;
      const needsOneDownmap = songDuration >= 240;
      if (needsOneDownmap && highestSps < 5.2 - SPS_TOLERANCE) return results;

      const minimumSps = songDuration < 120 ? 3.2 : 4.2;
      const meetsLowestRequirement = (sps: number) =>
         sps < minimumSps - SPS_TOLERANCE || sps <= highestSps * 0.4 + SPS_TOLERANCE;
      if (!needsOneDownmap && meetsLowestRequirement(highestSps)) return results;
      let reachedLowest = false;
      for (let index = 1; index < analyses.length; index++) {
         if (signal.aborted) return [];
         const previous = analyses[index - 1];
         const current = analyses[index];
         const previousSps = previous.total.perSecond;
         const currentSps = current.total.perSecond;
         const detail = `${DifficultyRename[current.difficulty]}: ${round(currentSps, 2)} SPS after ${DifficultyRename[previous.difficulty]}: ${round(previousSps, 2)} SPS.`;
         if (currentSps < previousSps * 0.6 - SPS_TOLERANCE) {
            results.push(result('maximum-drop', 'More than 40% SPS drop', detail));
         } else if (currentSps > previousSps * 0.9 + SPS_TOLERANCE) {
            results.push(
               result(
                  'minimum-drop',
                  'Less than 10% SPS drop needs review',
                  `${detail} This is allowed only when the highest effective-BPM sections decrease by more than 40%.`,
                  'warning',
               ),
            );
         }
         if (needsOneDownmap || meetsLowestRequirement(currentSps)) {
            reachedLowest = true;
            break;
         }
      }
      if (!reachedLowest) {
         if (needsOneDownmap) {
            results.push(
               result(
                  'missing-downmap',
                  'A lower difficulty is required',
                  'Songs from four to six minutes with a top difficulty of at least 5.20 SPS need one progressing downmap.',
               ),
            );
         } else {
            results.push(
               result(
                  'minimum-sps',
                  'Lowest difficulty requirement not met',
                  `Provide a progressing spread below ${minimumSps.toFixed(2)} SPS or at least 60% below the highest difficulty (${round(highestSps, 2)} SPS).`,
               ),
            );
         }
      }
      return results;
   },
};
