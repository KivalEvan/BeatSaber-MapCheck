import { toggleControl } from '../../types/checks/controls';
import { defineCheck } from '../../types/checks/order';

export const colorCheckDefinition = defineCheck({
   id: 'colorCheck',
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

export type IColorCheckParams = typeof colorCheckDefinition.defaults;
