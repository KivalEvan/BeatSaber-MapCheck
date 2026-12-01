import { round } from 'bsmap';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { hotStartDefinition, type IHotStartParams } from './hotStart.definition';
import { textCheckResult } from '../textCheckResult';

export const hotStartExecutor: ICheckExecutor<IHotStartParams> = {
   id: hotStartDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      if (context.target !== 'difficulty')
         throw new Error('Hot Start requires a difficulty beatmap.');
      const first = context.beatmap.playableRange?.first;
      return first !== undefined && first < params.time
         ? [
              textCheckResult(hotStartDefinition.id, 'hot-start', 'warning', [
                 'Hot start',
                 `${round(first, 2)}s`,
              ]),
           ]
         : [];
   },
};
