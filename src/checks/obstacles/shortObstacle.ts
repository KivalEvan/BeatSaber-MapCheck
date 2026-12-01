import { createObstacle, nearEqual, PosX, PosY } from 'bsmap';
import { ICheckExecutor, ICheckResult, ILocationRef } from '../../types/checks/contracts';
import { shortObstacleDefinition, type IShortObstacleParams } from './shortObstacle.definition';
import { PrecalculateKey, precalculated, type ObstacleTimeData } from '../../beatmap/precalculate';

function customIsLonger(
   obstacle: { precalculated: ObstacleTimeData },
   compareTo: { precalculated: ObstacleTimeData },
   prevOffset = 0,
): boolean {
   return (
      precalculated(obstacle)[PrecalculateKey.SECOND_TIME] +
         precalculated(obstacle)[PrecalculateKey.DURATION_SECOND_TIME] >
      precalculated(compareTo)[PrecalculateKey.SECOND_TIME] +
         precalculated(compareTo)[PrecalculateKey.DURATION_SECOND_TIME] +
         prevOffset
   );
}

function emptyObstacle() {
   return Object.assign(createObstacle({ time: Number.MIN_SAFE_INTEGER }), {
      precalculated: {
         [PrecalculateKey.SECOND_TIME]: 0,
         [PrecalculateKey.DURATION_SECOND_TIME]: 0,
      },
   });
}

export const shortObstacleExecutor: ICheckExecutor<IShortObstacleParams> = {
   id: shortObstacleDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (context.target !== 'difficulty') {
         throw new Error('<15ms Obstacle requires a difficulty beatmap.');
      }

      const locations: ILocationRef[] = [];
      const obstacles = context.beatmap.data.difficulty.obstacles;
      let obstacleLFull = emptyObstacle();
      let obstacleRFull = emptyObstacle();
      let obstacleLHalf = emptyObstacle();
      let obstacleRHalf = emptyObstacle();
      const addLocation = (index: number) => {
         locations.push({ source: 'obstacle', index, beat: obstacles[index].time });
      };

      for (let i = 0; i < obstacles.length; i++) {
         if (signal.aborted) return [];

         const obstacle = obstacles[i];
         const wallDuration = precalculated(obstacle)[PrecalculateKey.DURATION_SECOND_TIME];
         if (nearEqual(wallDuration, 0)) {
            addLocation(i);
         } else if (obstacle.posY === PosY.BOTTOM && obstacle.height > 2) {
            if (obstacle.width > 2 || (obstacle.width > 1 && obstacle.posX === 1)) {
               if (customIsLonger(obstacle, obstacleLFull)) {
                  if (wallDuration < params.minDuration) addLocation(i);
                  obstacleLFull = obstacle;
               }
               if (customIsLonger(obstacle, obstacleRFull)) {
                  if (wallDuration < params.minDuration) addLocation(i);
                  obstacleRFull = obstacle;
               }
            } else if (obstacle.width === 2) {
               if (obstacle.posX === PosX.LEFT && customIsLonger(obstacle, obstacleLFull)) {
                  if (wallDuration < params.minDuration) addLocation(i);
                  obstacleLFull = obstacle;
               } else if (
                  obstacle.posX === PosX.MIDDLE_RIGHT &&
                  customIsLonger(obstacle, obstacleRFull)
               ) {
                  if (wallDuration < params.minDuration) addLocation(i);
                  obstacleRFull = obstacle;
               }
            } else if (obstacle.width === 1) {
               if (obstacle.posX === PosX.MIDDLE_LEFT && customIsLonger(obstacle, obstacleLFull)) {
                  if (wallDuration < params.minDuration) addLocation(i);
                  obstacleLFull = obstacle;
               } else if (
                  obstacle.posX === PosX.MIDDLE_RIGHT &&
                  customIsLonger(obstacle, obstacleRFull)
               ) {
                  if (wallDuration < params.minDuration) addLocation(i);
                  obstacleRFull = obstacle;
               }
            }
         } else if (obstacle.posY === PosY.TOP && obstacle.height > 2 && wallDuration > 0) {
            if (obstacle.width > 2 || (obstacle.width > 1 && obstacle.posX === PosX.MIDDLE_LEFT)) {
               if (customIsLonger(obstacle, obstacleLHalf)) {
                  if (
                     wallDuration < params.minDuration &&
                     customIsLonger(obstacle, obstacleLFull, params.minDuration) &&
                     customIsLonger(obstacle, obstacleLHalf, params.minDuration)
                  ) {
                     addLocation(i);
                  }
                  obstacleLHalf = obstacle;
               }
               if (customIsLonger(obstacle, obstacleRHalf)) {
                  if (
                     wallDuration < params.minDuration &&
                     customIsLonger(obstacle, obstacleRFull, params.minDuration) &&
                     customIsLonger(obstacle, obstacleRHalf, params.minDuration)
                  ) {
                     addLocation(i);
                  }
                  obstacleRHalf = obstacle;
               }
            } else if (obstacle.width === 2) {
               if (obstacle.posX === PosX.LEFT && customIsLonger(obstacle, obstacleLHalf)) {
                  if (
                     wallDuration < params.minDuration &&
                     customIsLonger(obstacle, obstacleLFull, params.minDuration) &&
                     customIsLonger(obstacle, obstacleLHalf, params.minDuration)
                  ) {
                     addLocation(i);
                  }
                  obstacleLHalf = obstacle;
               } else if (
                  obstacle.posX === PosX.MIDDLE_RIGHT &&
                  customIsLonger(obstacle, obstacleRHalf)
               ) {
                  if (
                     wallDuration < params.minDuration &&
                     customIsLonger(obstacle, obstacleRFull, params.minDuration) &&
                     customIsLonger(obstacle, obstacleRHalf, params.minDuration)
                  ) {
                     addLocation(i);
                  }
                  obstacleRHalf = obstacle;
               }
            } else if (obstacle.width === 1) {
               if (obstacle.posX === PosX.MIDDLE_LEFT && customIsLonger(obstacle, obstacleLHalf)) {
                  if (
                     wallDuration < params.minDuration &&
                     customIsLonger(obstacle, obstacleLFull, params.minDuration) &&
                     customIsLonger(obstacle, obstacleLHalf, params.minDuration)
                  ) {
                     addLocation(i);
                  }
                  obstacleLHalf = obstacle;
               } else if (
                  obstacle.posX === PosX.MIDDLE_RIGHT &&
                  customIsLonger(obstacle, obstacleRHalf)
               ) {
                  if (
                     wallDuration < params.minDuration &&
                     customIsLonger(obstacle, obstacleRFull, params.minDuration) &&
                     customIsLonger(obstacle, obstacleRHalf, params.minDuration)
                  ) {
                     addLocation(i);
                  }
                  obstacleRHalf = obstacle;
               }
            }
         }
      }

      if (!locations.length) return [];
      return [
         {
            id: 'shortObstacle.short-duration',
            checkId: shortObstacleDefinition.id,
            code: 'short-duration',
            severity: 'warning',
            message: [{ type: 'text', text: '<15ms obstacle' }],
            locations,
         },
      ];
   },
};
