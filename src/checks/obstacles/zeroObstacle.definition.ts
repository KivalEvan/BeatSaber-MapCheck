import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IZeroObstacleParams = IToggleCheckParams;

export const zeroObstacleDefinition = defineToggleCheck({
   id: 'zeroObstacle',
   version: 1,
   category: 'obstacle',
   title: 'Zero Obstacle',
   description: 'Look for obstacle with zero value.',
   defaults: { enabled: true },
});
