import { getLastInteractiveTime, round } from 'bsmap';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { outroDefinition, type IOutroParams } from './outro.definition';
import { PrecalculateKey, precalculated, type TimedObject } from '../../beatmap/precalculate';

function result(code: string, label: string, value: string): ICheckResult {
   return {
      id: `outro.${code}`,
      checkId: outroDefinition.id,
      code,
      severity: 'rank',
      message: [
         { type: 'text', text: label },
         { type: 'text', text: value },
      ],
   };
}

function calculatedTime(object: TimedObject | undefined): number {
   return object ? precalculated(object)[PrecalculateKey.SECOND_TIME] : 0;
}

export const outroExecutor: ICheckExecutor<IOutroParams> = {
   id: outroDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      if (context.target !== 'difficulty')
         throw new Error('Quick Outro requires a difficulty beatmap.');
      const duration = context.audioDuration || context.mapDuration || 0;
      if (duration === 0) return [];
      const beatmap = context.beatmap;
      const interactiveOutro = beatmap.timeProcessor.toRealTime(
         getLastInteractiveTime(beatmap.data),
      );
      const lightshow = beatmap.data.lightshow;
      const objectOutro = Math.max(
         interactiveOutro,
         calculatedTime(lightshow.basicEvents.at(-1)),
         calculatedTime(lightshow.waypoints.at(-1)),
         calculatedTime(lightshow.lightColorEventBoxGroups.at(-1)),
         calculatedTime(lightshow.lightRotationEventBoxGroups.at(-1)),
         calculatedTime(lightshow.lightTranslationEventBoxGroups.at(-1)),
         calculatedTime(lightshow.fxEventBoxGroups.at(-1)),
      );
      const results: ICheckResult[] = [];
      if (duration - params.min <= interactiveOutro)
         results.push(result('quick', 'Quick outro', `${round(duration - interactiveOutro, 2)}s`));
      if (duration - params.max > objectOutro)
         results.push(result('empty', 'Empty outro', `${round(duration - objectOutro, 2)}s`));
      return signal.aborted ? [] : results;
   },
};
