import { getFirstInteractiveTime, round } from 'bsmap';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { hotStartDefinition, type IHotStartParams } from './hotStart.definition';
import { textCheckResult } from '../textCheckResult';

export const hotStartExecutor: ICheckExecutor<IHotStartParams> = {
   id: hotStartDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      if (context.target !== 'difficulty')
         throw new Error('Hot Start requires a difficulty beatmap.');
      const result = context.beatmap.timeProcessor.toRealTime(
         getFirstInteractiveTime(context.beatmap.data),
      );
      return result < params.time
         ? [
              textCheckResult(hotStartDefinition.id, 'hot-start', 'warning', [
                 'Hot start',
                 `${round(result, 2)}s`,
              ]),
           ]
         : [];
   },
};
