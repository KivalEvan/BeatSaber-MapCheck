import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IRankableObstacleParams extends IJsonObject {
   readonly enabled: boolean;
}

export const rankableObstacleDefinition: ICheckDefinition<IRankableObstacleParams> = {
   id: 'rankableObstacle',
   version: 1,
   category: 'obstacle',
   title: 'Unrankable Obstacle',
   description: 'Look for non-standard obstacle shape in playable space.',
   order: {
      input: CheckInputOrder.OBSTACLES_RANKABLE,
      output: CheckOutputOrder.OBSTACLES_RANKABLE,
   },
   defaults: { enabled: false },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Unrankable Obstacle',
         description: 'Look for non-standard obstacle shape in playable space.',
      },
   ],
};
