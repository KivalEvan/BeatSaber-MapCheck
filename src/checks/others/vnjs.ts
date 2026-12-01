import { ICheckExecutor, ICheckResult, ILocationRef } from '../../types/checks/contracts';
import { type IVnjsParams, vnjsDefinition } from './vnjs.definition';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';

function result(code: string, label: string, locations: ILocationRef[]): ICheckResult {
   return {
      id: `vnjs.${code}`,
      checkId: vnjsDefinition.id,
      code,
      severity: 'warning',
      message: [{ type: 'text', text: label }],
      locations,
   };
}

export const vnjsExecutor: ICheckExecutor<IVnjsParams> = {
   id: vnjsDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (context.target !== 'difficulty')
         throw new Error('Variable NJS requires a difficulty beatmap.');
      const { njs } = context.beatmap;
      const njsEvents = context.beatmap.data.difficulty.njsEvents;
      const slow: ILocationRef[] = [];
      const high: ILocationRef[] = [];
      const quick: ILocationRef[] = [];
      let currentNjs = njs.value;
      let previousTime = 0;
      for (let index = 0; index < njsEvents.length; index++) {
         if (signal.aborted) return [];
         const event = njsEvents[index];
         const location = { source: 'njsEvent', index, beat: event.time } as const;
         if (!event.previous && njs.value + event.value < 4) slow.push(location);
         if (!event.previous && njs.value + event.value > 24) high.push(location);
         if (event.previous || !event.time) continue;
         const timeDiff = precalculated(event)[PrecalculateKey.SECOND_TIME] - previousTime;
         const njsDiff = njs.value + event.value - currentNjs;
         if (Math.abs(njsDiff / timeDiff) > 2) quick.push(location);
         previousTime = precalculated(event)[PrecalculateKey.SECOND_TIME];
         currentNjs = njs.value + event.value;
      }
      const results: ICheckResult[] = [];
      if (slow.length) results.push(result('very-slow', 'Very slow vNJS', slow));
      if (high.length) results.push(result('very-high', 'Very high vNJS', high));
      if (quick.length) results.push(result('quick-change', 'Quick vNJS change', quick));
      return results;
   },
};
