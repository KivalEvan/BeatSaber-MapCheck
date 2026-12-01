import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface INjsParams extends IJsonObject {
   readonly enabled: boolean;
}

export const njsDefinition: ICheckDefinition<INjsParams> = {
   id: 'njs',
   version: 1,
   category: 'other',
   title: 'NJS Check',
   description: 'Check note jump speed for suitable value.',
   order: { input: CheckInputOrder.OTHERS_NJS, output: CheckOutputOrder.OTHERS_NJS },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'NJS Check',
         description: 'Check note jump speed for suitable value.',
      },
   ],
};
