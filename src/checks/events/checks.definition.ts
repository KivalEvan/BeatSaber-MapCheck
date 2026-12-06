import { numberControl } from '../../types/checks/controls';
import {
   defineCheckWithToggle,
   defineToggleCheck,
   type IToggleCheckParams,
} from '../../types/checks/order';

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

export type IInvalidEventBoxParams = IToggleCheckParams;

export const invalidEventBoxDefinition = defineToggleCheck({
   id: 'invalidEventBox',
   category: 'event',
   title: 'Invalid Event Box',
   description: 'Check for valid event box group usage.',
});

export const unlitBombDefinition = defineCheckWithToggle({
   id: 'unlitBomb',
   version: 2,
   category: 'event',
   title: 'Unlit Bomb',
   description: 'Check basic lighting before bombs. GLS and custom lighting require manual review.',
   defaults: {
      enabled: true,
      rule: 'general' as 'general' | 'beatleader',
      minBrightness: 0.5,
      reactionTime: 0.25,
   },
   controls: [
      {
         type: 'select',
         key: 'rule',
         label: 'Mode',
         options: [
            { label: 'Approximate lighting', value: 'general' },
            { label: 'Continuous basic lighting', value: 'beatleader' },
         ],
      },
      numberControl('minBrightness', 'Min brightness (cont.; 1 = 100%)', {
         min: 0,
         step: 0.05,
         decimals: 3,
         absolute: true,
      }),
      numberControl('reactionTime', 'Light before hit (cont., s)', {
         min: 0,
         step: 0.05,
         decimals: 3,
         absolute: true,
      }),
   ],
});

export type IUnlitBombParams = typeof unlitBombDefinition.defaults;

export default [insufficientLightDefinition, invalidEventBoxDefinition, unlitBombDefinition];
