import { numberControl, toggleControl } from '../../types/checks/controls';
import { defineCheck } from '../../types/checks/order';
import { controlGroup } from '../groupedControls';

export const outroDefinition = defineCheck({
   id: 'outro',
   category: 'other',
   title: 'Quick Outro',
   description: 'Check for last interactive or light event before end.',
   defaults: { enabled: true, min: 2, max: 15, minimumInclusive: false, checkMaximum: true },
   controls: [
      controlGroup(
         toggleControl('enabled', 'Quick Outro (s): ', {
            description: 'Check for last interactive or light event before end.',
         }),
      ),
      controlGroup(
         numberControl('min', 'Minimum Interactive Time: ', {
            min: 0,
            step: 0.1,
            absolute: true,
            decimals: 3,
         }),
      ),
      controlGroup(
         numberControl('max', 'Maximum Final Object Time: ', {
            min: 0,
            step: 0.1,
            absolute: true,
            decimals: 3,
         }),
      ),
      toggleControl('minimumInclusive', 'Allow exactly the minimum outro'),
      toggleControl('checkMaximum', 'Check maximum empty outro'),
   ],
});

export type IOutroParams = typeof outroDefinition.defaults;
