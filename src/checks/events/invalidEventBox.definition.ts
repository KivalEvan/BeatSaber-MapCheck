import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IInvalidEventBoxParams extends IJsonObject {
   readonly enabled: boolean;
}

export const invalidEventBoxDefinition: ICheckDefinition<IInvalidEventBoxParams> = {
   id: 'invalidEventBox',
   version: 1,
   category: 'event',
   title: 'Invalid Event Box',
   description: 'Check for valid event box group usage.',
   order: {
      input: CheckInputOrder.EVENTS_INVALID_EVENT_BOX,
      output: CheckOutputOrder.EVENTS_INVALID_EVENT_BOX,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Invalid Event Box',
         description: 'Check for valid event box group usage.',
      },
   ],
};
