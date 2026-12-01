import { tempoControl } from '../../types/checks/controls';
import { defineCheckWithToggle } from '../../types/checks/order';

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
