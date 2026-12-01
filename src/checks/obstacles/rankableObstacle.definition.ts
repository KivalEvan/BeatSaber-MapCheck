import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IRankableObstacleParams = IToggleCheckParams;

export const rankableObstacleDefinition = defineToggleCheck({
   id: 'rankableObstacle',
   category: 'obstacle',
   title: 'Unrankable Obstacle',
   description: 'Look for non-standard obstacle shape in playable space.',
   enabled: false,
});
