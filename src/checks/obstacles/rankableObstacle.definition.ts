import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IRankableObstacleParams = IToggleCheckParams;

export const rankableObstacleDefinition = defineToggleCheck({
   id: 'rankableObstacle',
   version: 1,
   category: 'obstacle',
   title: 'Unrankable Obstacle',
   description: 'Look for non-standard obstacle shape in playable space.',
   defaults: { enabled: false },
});
