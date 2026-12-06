import { isZeroValueObstacle } from 'bsmap';
import type { ICheckExecutor, ICheckResult, ILocationRef } from '../../types/checks/contracts.ts';
import {
   type IZeroObstacleParams,
   zeroObstacleDefinition,
   rankableObstacleDefinition,
   type IRankableObstacleParams,
} from './checks.definition.ts';
import { textCheckResult } from '../textCheckResult.ts';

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
         textCheckResult(zeroObstacleDefinition.id, 'zero-value', 'error', 'Zero value obstacle', {
            locations,
         }),
      ];
   },
};

export const rankableObstacleExecutor: ICheckExecutor<IRankableObstacleParams> = {
   id: rankableObstacleDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (context.target !== 'difficulty') {
         throw new Error('Unrankable Obstacle requires a difficulty beatmap.');
      }

      const obstacles = context.beatmap.data.difficulty.obstacles;
      const locations: ILocationRef[] = [];
      for (let index = 0; index < obstacles.length; index++) {
         if (signal.aborted) return [];

         const obstacle = obstacles[index];
         if (
            (obstacle.posX < 0 && obstacle.posX + obstacle.width > 0) ||
            (0 <= obstacle.posX &&
               obstacle.posX <= 3 &&
               ((obstacle.posY === 0 && obstacle.height !== 5) ||
                  (obstacle.posY === 2 && obstacle.height !== 3) ||
                  obstacle.posY === 1 ||
                  obstacle.posX + obstacle.width > 4))
         ) {
            locations.push({ source: 'obstacle', index, beat: obstacle.time });
         }
      }

      if (!locations.length) return [];
      return [
         {
            id: 'rankableObstacle.unrankable',
            checkId: rankableObstacleDefinition.id,
            code: 'unrankable',
            severity: 'rank',
            message: [{ type: 'text', text: 'Unrankable obstacle' }],
            locations,
         },
      ];
   },
};
