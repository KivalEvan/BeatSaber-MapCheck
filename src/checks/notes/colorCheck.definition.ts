import { toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';

export interface IColorCheckParams extends IJsonObject {
   readonly enabled: boolean;
}

export const colorCheckDefinition = defineCheck<IColorCheckParams>({
   id: 'colorCheck',
   version: 1,
   category: 'note',
   title: 'Color Check',
   description: 'Compare note color with other colored note and the arrow on itself.',
   defaults: { enabled: true },
   controls: [
      toggleControl('enabled', 'Color Check (EXPERIMENTAL)', {
         description: 'Compare note color with other colored note and the arrow on itself.',
      }),
   ],
});
