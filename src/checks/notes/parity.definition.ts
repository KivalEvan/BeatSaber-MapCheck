import { toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';
import { controlGroup } from '../groupedControls';

export interface IParityParams extends IJsonObject {
   readonly enabled: boolean;
   warningThres: number;
   errorThres: number;
   allowedRot: number;
}

export const parityDefinition = defineCheck<IParityParams>({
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
