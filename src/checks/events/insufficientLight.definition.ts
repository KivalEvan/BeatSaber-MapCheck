import { numberControl } from '../../types/checks/controls';
import { defineCheckWithToggle } from '../../types/checks/order';

export const insufficientLightDefinition = defineCheckWithToggle({
   id: 'insufficientLight',
   version: 2,
   category: 'event',
   title: 'Insufficient Lighting Event',
   description: 'Check basic light events. GLS lightshows require manual review.',
   defaults: {
      enabled: true,
      rule: 'general' as 'general' | 'beatleader',
      minEvents: 11,
      minEventsPerBeat: 1,
   },
   controls: [
      {
         type: 'select',
         key: 'rule',
         label: 'Mode',
         options: [
            { label: 'Event count', value: 'general' },
            { label: 'Events per beat', value: 'beatleader' },
         ],
      },
      numberControl('minEvents', 'Min non-off events (count)', {
         min: 0,
         step: 1,
         integer: true,
         absolute: true,
      }),
      numberControl('minEventsPerBeat', 'Min events per beat (density)', {
         min: 0,
         step: 0.1,
         decimals: 3,
         absolute: true,
      }),
   ],
});

export type IInsufficientLightParams = typeof insufficientLightDefinition.defaults;
