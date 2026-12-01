import { tempoControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheckWithToggle } from '../../types/checks/order';

export interface ICenterObstacleParams extends IJsonObject {
   readonly enabled: boolean;
   readonly recovery: number;
}

export const centerObstacleDefinition = defineCheckWithToggle<ICenterObstacleParams>({
   id: 'centerObstacle',
   version: 1,
   category: 'obstacle',
   title: '2-wide Center Obstacle',
   description:
      'Look for 2-wide center obstacle including obstacles that are relatively close to each other.',
   defaults: { enabled: true, recovery: 0.25 },
   controls: [tempoControl('recovery', 'recovery time (ms): ', ' (beat): ', { beatMax: 0.1 })],
});
