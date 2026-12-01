import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IVnjsParams extends IJsonObject {
   readonly enabled: boolean;
}

export const vnjsDefinition: ICheckDefinition<IVnjsParams> = {
   id: 'vnjs',
   version: 1,
   category: 'other',
   title: 'Variable NJS',
   description: 'Look for appropriate variable NJS by change speed and relative NJS from base.',
   order: { input: CheckInputOrder.OTHERS_VNJS, output: CheckOutputOrder.OTHERS_VNJS },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Variable NJS',
         description:
            'Look for appropriate variable NJS by change speed and relative NJS from base.',
      },
   ],
};
