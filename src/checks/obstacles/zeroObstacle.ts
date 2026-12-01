import { isZeroValueObstacle } from 'bsmap';
import { ICheckExecutor, ICheckResult, ILocationRef } from '../../types/checks/contracts';
import { type IZeroObstacleParams, zeroObstacleDefinition } from './zeroObstacle.definition';

export const zeroObstacleExecutor: ICheckExecutor<IZeroObstacleParams> = {
   id: zeroObstacleDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (context.target !== 'difficulty') {
         throw new Error('Zero Obstacle requires a difficulty beatmap.');
      }

      const locations: ILocationRef[] = [];
      const obstacles = context.beatmap.data.difficulty.obstacles;

      for (let index = 0; index < obstacles.length; index++) {
         if (signal.aborted) return [];

         const obstacle = obstacles[index];
         if (isZeroValueObstacle(obstacle)) {
            locations.push({
               source: 'obstacle',
               index,
               beat: obstacle.time,
            });
         }
      }

      if (!locations.length) return [];
      return [
         {
            id: 'zeroObstacle.zero-value',
            checkId: zeroObstacleDefinition.id,
            code: 'zero-value',
            severity: 'error',
            message: [{ type: 'text', text: 'Zero value obstacle' }],
            locations,
         },
      ];
   },
};
