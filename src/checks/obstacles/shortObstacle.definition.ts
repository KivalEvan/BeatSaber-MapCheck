import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IShortObstacleParams extends IJsonObject {
   readonly enabled: boolean;
   readonly minDuration: number;
}

export const shortObstacleDefinition: ICheckDefinition<IShortObstacleParams> = {
   id: 'shortObstacle',
   version: 1,
   category: 'obstacle',
   title: '<15ms Obstacle',
   description:
      'Look for obstacle with inadequate duration.\nThis causes player to not take damage when in collision with obstacle.',
   order: {
      input: CheckInputOrder.OBSTACLES_SHORT,
      output: CheckOutputOrder.OBSTACLES_SHORT,
   },
   defaults: { enabled: true, minDuration: 0.015 },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: '<15ms Obstacle',
         description:
            'Look for obstacle with inadequate duration.\nThis causes player to not take damage when in collision with obstacle.',
      },
   ],
};
