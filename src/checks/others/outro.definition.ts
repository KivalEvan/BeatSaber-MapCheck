import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IOutroParams extends IJsonObject {
   readonly enabled: boolean;
   min: number;
   max: number;
}

export const outroDefinition: ICheckDefinition<IOutroParams> = {
   id: 'outro',
   version: 1,
   category: 'other',
   title: 'Quick Outro',
   description: 'Check for last interactive or light event before end.',
   order: { input: CheckInputOrder.OTHERS_OUTRO, output: CheckOutputOrder.OTHERS_OUTRO },
   defaults: { enabled: true, min: 2, max: 15 },
   controls: [
      {
         type: 'group',
         label: '',
         controls: [
            {
               type: 'toggle',
               key: 'enabled',
               label: 'Quick Outro (s): ',
               description: 'Check for last interactive or light event before end.',
            },
         ],
      },
      {
         type: 'group',
         label: '',
         controls: [
            {
               type: 'number',
               key: 'min',
               label: 'Minimum Interactive Time: ',
               min: 0,
               step: 0.1,
               absolute: true,
               decimals: 3,
            },
         ],
      },
      {
         type: 'group',
         label: '',
         controls: [
            {
               type: 'number',
               key: 'max',
               label: 'Maximum Final Object Time: ',
               min: 0,
               step: 0.1,
               absolute: true,
               decimals: 3,
            },
         ],
      },
   ],
};
