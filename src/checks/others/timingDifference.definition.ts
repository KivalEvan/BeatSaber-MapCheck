import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface ITimingDifferenceParams extends IJsonObject {
   readonly enabled: boolean;
}

export const timingDifferenceDefinition: ICheckDefinition<ITimingDifferenceParams> = {
   id: 'timingDifference',
   version: 1,
   category: 'other',
   title: 'Timing Difference',
   description: 'Check for timing difference between current and above difficulty.',
   order: {
      input: CheckInputOrder.OTHERS_TIMING_DIFFERENCE,
      output: CheckOutputOrder.OTHERS_TIMING_DIFFERENCE,
   },
   defaults: { enabled: false },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Timing Difference',
         description: 'Check for timing difference between current and above difficulty.',
      },
   ],
};
