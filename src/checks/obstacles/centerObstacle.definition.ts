import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface ICenterObstacleParams extends IJsonObject {
   readonly enabled: boolean;
   readonly recovery: number;
}

export const centerObstacleDefinition: ICheckDefinition<ICenterObstacleParams> = {
   id: 'centerObstacle',
   version: 1,
   category: 'obstacle',
   title: '2-wide Center Obstacle',
   description:
      'Look for 2-wide center obstacle including obstacles that are relatively close to each other.',
   order: {
      input: CheckInputOrder.OBSTACLES_CENTER,
      output: CheckOutputOrder.OBSTACLES_CENTER,
   },
   defaults: { enabled: true, recovery: 0.25 },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: '2-wide Center Obstacle',
         description:
            'Look for 2-wide center obstacle including obstacles that are relatively close to each other.',
      },
      {
         type: 'tempo',
         key: 'recovery',
         label: 'recovery time (ms): ',
         beatLabel: ' (beat): ',
         storedUnit: 'seconds',
         min: 0,
         beatMin: 0,
         beatMax: 0.1,
      },
   ],
};
