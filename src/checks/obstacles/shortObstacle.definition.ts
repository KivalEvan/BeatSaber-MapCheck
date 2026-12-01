import { numberControl, toggleControl } from '../../types/checks/controls';
import { defineCheckWithToggle } from '../../types/checks/order';

export const shortObstacleDefinition = defineCheckWithToggle({
   id: 'shortObstacle',
   category: 'obstacle',
   title: 'Short Obstacle',
   description: 'Check short obstacles and the applicable trailing-wall exceptions.',
   defaults: {
      enabled: true,
      minDuration: 0.015,
      BeatLeader: false,
      trailingMinDuration: 0.0138,
      longWallGrace: 0.25,
      anyWallGrace: 0.1,
   } as const,
   controls: [
      numberControl('minDuration', 'Min duration (standard, s)', {
         min: 0,
         step: 0.001,
         absolute: true,
         decimals: 4,
      }),
      toggleControl('BeatLeader', 'Allow trailing walls', {
         description: 'Check each lane for short walls following a preceding wall.',
      }),
      numberControl('trailingMinDuration', 'Min duration (trailing, s)', {
         min: 0,
         step: 0.0001,
         absolute: true,
         decimals: 4,
      }),
      numberControl('longWallGrace', 'After a longer wall (s)', {
         min: 0,
         step: 0.01,
         absolute: true,
         decimals: 3,
      }),
      numberControl('anyWallGrace', 'After any wall (s)', {
         min: 0,
         step: 0.01,
         absolute: true,
         decimals: 3,
      }),
   ],
});

export type IShortObstacleParams = typeof shortObstacleDefinition.defaults;
