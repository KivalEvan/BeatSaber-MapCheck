import { toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';

export interface IParityParams extends IJsonObject {
   readonly enabled: boolean;
   warningThres: number;
   errorThres: number;
   allowedRot: number;
}

export const parityDefinition = defineCheck<IParityParams>({
   id: 'parity',
   version: 1,
   category: 'note',
   title: 'Parity Check',
   description: 'Perform parity check.',
   defaults: { enabled: true, warningThres: 90, errorThres: 45, allowedRot: 90 },
   controls: [
      {
         type: 'group',
         label: '',
         controls: [
            toggleControl('enabled', 'Parity Check', { description: 'Perform parity check.' }),
         ],
      },
   ],
});
