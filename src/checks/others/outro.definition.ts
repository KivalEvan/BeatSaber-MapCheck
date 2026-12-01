import { numberControl, toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';

export interface IOutroParams extends IJsonObject {
   readonly enabled: boolean;
   min: number;
   max: number;
}

export const outroDefinition = defineCheck<IOutroParams>({
   id: 'outro',
   version: 1,
   category: 'other',
   title: 'Quick Outro',
   description: 'Check for last interactive or light event before end.',
   defaults: { enabled: true, min: 2, max: 15 },
   controls: [
      {
         type: 'group',
         label: '',
         controls: [
            toggleControl('enabled', 'Quick Outro (s): ', {
               description: 'Check for last interactive or light event before end.',
            }),
         ],
      },
      {
         type: 'group',
         label: '',
         controls: [
            numberControl('min', 'Minimum Interactive Time: ', {
               min: 0,
               step: 0.1,
               absolute: true,
               decimals: 3,
            }),
         ],
      },
      {
         type: 'group',
         label: '',
         controls: [
            numberControl('max', 'Maximum Final Object Time: ', {
               min: 0,
               step: 0.1,
               absolute: true,
               decimals: 3,
            }),
         ],
      },
   ],
});
