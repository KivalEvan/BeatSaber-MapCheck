import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IZeroObstacleParams = IToggleCheckParams;

export const zeroObstacleDefinition = defineToggleCheck({
   id: 'zeroObstacle',
   category: 'obstacle',
   title: 'Zero Obstacle',
   description: 'Look for obstacle with zero value.',
});
