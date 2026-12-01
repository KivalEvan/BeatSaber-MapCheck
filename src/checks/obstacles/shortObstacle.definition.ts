import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheckWithToggle } from '../../types/checks/order';

export interface IShortObstacleParams extends IJsonObject {
   readonly enabled: boolean;
   readonly minDuration: number;
}

export const shortObstacleDefinition = defineCheckWithToggle<IShortObstacleParams>({
   id: 'shortObstacle',
   version: 1,
   category: 'obstacle',
   title: '<15ms Obstacle',
   description:
      'Look for obstacle with inadequate duration.\nThis causes player to not take damage when in collision with obstacle.',
   defaults: { enabled: true, minDuration: 0.015 },
   controls: [],
});
