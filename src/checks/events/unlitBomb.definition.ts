import { numberControl } from '../../types/checks/controls';
import { defineCheckWithToggle } from '../../types/checks/order';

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
