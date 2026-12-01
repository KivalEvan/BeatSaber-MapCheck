import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IInsufficientLightParams extends IJsonObject {
   readonly enabled: boolean;
}

export const insufficientLightDefinition: ICheckDefinition<IInsufficientLightParams> = {
   id: 'insufficientLight',
   version: 1,
   category: 'event',
   title: 'Insufficient Lighting Event',
   description: 'Check if there is enough light event.',
   order: {
      input: CheckInputOrder.EVENTS_INSUFFICIENT_LIGHT,
      output: CheckOutputOrder.EVENTS_INSUFFICIENT_LIGHT,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Insufficient Lighting Event',
         description: 'Check if there is enough light event.',
      },
   ],
};
