import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IZeroObstacleParams extends IJsonObject {
   readonly enabled: boolean;
}

export const zeroObstacleDefinition: ICheckDefinition<IZeroObstacleParams> = {
   id: 'zeroObstacle',
   version: 1,
   category: 'obstacle',
   title: 'Zero Obstacle',
   description: 'Look for obstacle with zero value.',
   order: {
      input: CheckInputOrder.OBSTACLES_ZERO,
      output: CheckOutputOrder.OBSTACLES_ZERO,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Zero Obstacle',
         description: 'Look for obstacle with zero value.',
      },
   ],
};
