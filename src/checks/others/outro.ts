import { round } from 'bsmap';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { outroDefinition, type IOutroParams } from './outro.definition';
import { PrecalculateKey, precalculated, type PreparedBeatmap } from '../../beatmap/precalculate';
import { textCheckResult } from '../textCheckResult';

function result(code: string, label: string, value: string): ICheckResult {
   return textCheckResult(outroDefinition.id, code, 'rank', [label, value]);
}

/** Finds declared event times, including group offsets but not per-light beat distribution. */
function lastLightshowTime(lightshow: PreparedBeatmap['lightshow'], signal: AbortSignal): number {
   let last = 0;
   for (const events of [
      lightshow.basicEvents,
      lightshow.colorBoostEvents,
      lightshow.waypoints,
      lightshow.lightColorEventBoxGroups,
      lightshow.lightRotationEventBoxGroups,
      lightshow.lightTranslationEventBoxGroups,
      lightshow.fxEventBoxGroups,
   ]) {
      for (const event of events) {
         if (signal.aborted) return last;
         last = Math.max(last, precalculated(event)[PrecalculateKey.SECOND_TIME]);
         if ('boxes' in event) {
            for (const box of event.boxes) {
               for (const item of box.events) {
                  if (signal.aborted) return last;
                  last = Math.max(last, precalculated(item)[PrecalculateKey.SECOND_TIME]);
               }
            }
         }
      }
   }
   return last;
}

export const outroExecutor: ICheckExecutor<IOutroParams> = {
   id: outroDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      if (context.target !== 'difficulty')
         throw new Error('Quick Outro requires a difficulty beatmap.');
      const duration = context.audioDuration;
      if (duration === null) {
         return [
            textCheckResult(
               outroDefinition.id,
               'audio-duration-unavailable',
               'warning',
               'Load or reload the song audio to check the outro.',
            ),
         ];
      }
      if (duration === 0) return [];
      const beatmap = context.beatmap;
      const lastInteractiveTime = beatmap.orderedDifficulty.chains.reduce((last, chain) => {
         const link = precalculated(chain)[PrecalculateKey.CHAIN_LINKS].at(-1);
         return link ? Math.max(last, precalculated(link)[PrecalculateKey.SECOND_TIME]) : last;
      }, beatmap.playableRange?.last ?? 0);
      const results: ICheckResult[] = [];
      const remaining = duration - lastInteractiveTime;
      if (params.minimumInclusive ? remaining < params.min : remaining <= params.min)
         results.push(result('quick', 'Quick outro', `${round(remaining, 2)}s`));
      if (params.checkMaximum) {
         const objectOutro = Math.max(
            lastInteractiveTime,
            lastLightshowTime(beatmap.data.lightshow, signal),
         );
         if (duration - params.max > objectOutro)
            results.push(result('empty', 'Empty outro', `${round(duration - objectOutro, 2)}s`));
      }
      return signal.aborted ? [] : results;
   },
};
