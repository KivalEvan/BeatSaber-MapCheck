import { numberControl, tempoControl, toggleControl } from '../../types/checks/controls';
import {
   defineCheckWithToggle,
   defineToggleCheck,
   type IToggleCheckParams,
} from '../../types/checks/order';

export const centerObstacleDefinition = defineCheckWithToggle({
   id: 'centerObstacle',
   category: 'obstacle',
   title: '2-wide Center Obstacle',
   description:
      'Look for 2-wide center obstacle including obstacles that are relatively close to each other.',
   defaults: { enabled: true, recovery: 0.25 } as const,
   controls: [tempoControl('recovery', 'recovery time (ms): ', ' (beat): ', { beatMax: 0.1 })],
});

export type ICenterObstacleParams = typeof centerObstacleDefinition.defaults;

export type IRankableObstacleParams = IToggleCheckParams;

export const rankableObstacleDefinition = defineToggleCheck({
   id: 'rankableObstacle',
   category: 'obstacle',
   title: 'Unrankable Obstacle',
   description: 'Look for non-standard obstacle shape in playable space.',
   enabled: false,
});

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

export type IZeroObstacleParams = IToggleCheckParams;

export const zeroObstacleDefinition = defineToggleCheck({
   id: 'zeroObstacle',
   category: 'obstacle',
   title: 'Zero Obstacle',
   description: 'Look for obstacle with zero value.',
});

export default [
   centerObstacleDefinition,
   rankableObstacleDefinition,
   shortObstacleDefinition,
   zeroObstacleDefinition,
];
