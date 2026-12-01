import { toggleControl } from '../../types/checks/controls';
import { defineCheck } from '../../types/checks/order';
import { controlGroup } from '../groupedControls';

export const parityDefinition = defineCheck({
   id: 'parity',
   category: 'note',
   title: 'Parity Check',
   description: 'Perform parity check.',
   defaults: { enabled: true, warningThres: 90, errorThres: 45, allowedRot: 90 },
   controls: [
      controlGroup(
         toggleControl('enabled', 'Parity Check', { description: 'Perform parity check.' }),
      ),
   ],
});

export type IParityParams = typeof parityDefinition.defaults;
