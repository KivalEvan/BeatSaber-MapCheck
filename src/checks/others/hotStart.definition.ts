import { numberControl, toggleControl } from '../../types/checks/controls';
import { defineCheck } from '../../types/checks/order';

export const hotStartDefinition = defineCheck({
   id: 'hotStart',
   category: 'other',
   title: 'Hot Start',
   description: 'Check for first interactive object starting from start time.',
   defaults: { enabled: true, time: 1.5 },
   controls: [
      toggleControl('enabled', 'Hot Start (s): ', {
         description: 'Check for first interactive object starting from start time.',
      }),
      numberControl('time', '', { min: 0, step: 0.1, absolute: true, decimals: 3 }),
   ],
});

export type IHotStartParams = typeof hotStartDefinition.defaults;
