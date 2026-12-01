import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IOutsidePlayableParams extends IJsonObject {
   readonly enabled: boolean;
}

export const outsidePlayableDefinition: ICheckDefinition<IOutsidePlayableParams> = {
   id: 'outsidePlayable',
   version: 1,
   category: 'other',
   title: 'Outside Playable Object',
   description: 'Look for any object starting before and after song timer.',
   order: {
      input: CheckInputOrder.OTHERS_OUTSIDE_PLAYABLE,
      output: CheckOutputOrder.OTHERS_OUTSIDE_PLAYABLE,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Outside Playable Object',
         description: 'Look for any object starting before and after song timer.',
      },
   ],
};
