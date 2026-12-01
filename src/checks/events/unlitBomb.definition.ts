import { numberControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheckWithToggle } from '../../types/checks/order';

export interface IUnlitBombParams extends IJsonObject {
   readonly enabled: boolean;
   rule: 'general' | 'beatleader';
   minBrightness: number;
   reactionTime: number;
}

export const unlitBombDefinition = defineCheckWithToggle<IUnlitBombParams>({
   id: 'unlitBomb',
   version: 2,
   category: 'event',
   title: 'Unlit Bomb',
   description: 'Check basic lighting before bombs. GLS and custom lighting require manual review.',
   defaults: { enabled: true, rule: 'general', minBrightness: 0.5, reactionTime: 0.25 },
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
