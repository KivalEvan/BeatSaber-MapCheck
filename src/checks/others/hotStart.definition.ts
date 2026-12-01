import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IHotStartParams extends IJsonObject {
   readonly enabled: boolean;
   time: number;
}

export const hotStartDefinition: ICheckDefinition<IHotStartParams> = {
   id: 'hotStart',
   version: 1,
   category: 'other',
   title: 'Hot Start',
   description: 'Check for first interactive object starting from start time.',
   order: { input: CheckInputOrder.OTHERS_HOT_START, output: CheckOutputOrder.OTHERS_HOT_START },
   defaults: { enabled: true, time: 1.5 },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Hot Start (s): ',
         description: 'Check for first interactive object starting from start time.',
      },
      { type: 'number', key: 'time', label: '', min: 0, step: 0.1, absolute: true, decimals: 3 },
   ],
};
