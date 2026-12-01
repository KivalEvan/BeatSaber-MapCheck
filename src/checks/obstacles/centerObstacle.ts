import { createObstacle, PosX, PosY } from 'bsmap';
import { ICheckExecutor, ICheckResult, ILocationRef } from '../../types/checks/contracts';
import { centerObstacleDefinition, type ICenterObstacleParams } from './centerObstacle.definition';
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

export const centerObstacleExecutor: ICheckExecutor<ICenterObstacleParams> = {
   id: centerObstacleDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (context.target !== 'difficulty') {
         throw new Error('2-wide Center Obstacle requires a difficulty beatmap.');
      }

      const obstacles = context.beatmap.data.difficulty.obstacles;
      const locations: ILocationRef[] = [];
      let obstacleLeftFull = Object.assign(createObstacle(), {
         precalculated: {
            [PrecalculateKey.SECOND_TIME]: 0,
            [PrecalculateKey.DURATION_SECOND_TIME]: 0,
         },
      });
      let obstacleRightFull = Object.assign(createObstacle(), {
         precalculated: {
            [PrecalculateKey.SECOND_TIME]: 0,
            [PrecalculateKey.DURATION_SECOND_TIME]: 0,
         },
      });
      const addLocation = (index: number) => {
         locations.push({ source: 'obstacle', index, beat: obstacles[index].time });
      };

      for (let i = 0; i < obstacles.length; i++) {
         if (signal.aborted) return [];

         const obstacle = obstacles[i];
         if (obstacle.posY < PosY.TOP && obstacle.height > 1) {
            if (obstacle.width > 2) {
               addLocation(i);
               if (customIsLonger(obstacle, obstacleLeftFull)) obstacleLeftFull = obstacle;
               if (customIsLonger(obstacle, obstacleRightFull)) obstacleRightFull = obstacle;
            }
            if (obstacle.width === 2) {
               if (obstacle.posX === PosX.LEFT && customIsLonger(obstacle, obstacleLeftFull)) {
                  if (
                     precalculated(obstacle)[PrecalculateKey.SECOND_TIME] >
                        precalculated(obstacleRightFull)[PrecalculateKey.SECOND_TIME] -
                           params.recovery &&
                     precalculated(obstacle)[PrecalculateKey.SECOND_TIME] <
                        precalculated(obstacleRightFull)[PrecalculateKey.SECOND_TIME] +
                           precalculated(obstacleRightFull)[PrecalculateKey.DURATION_SECOND_TIME] +
                           params.recovery
                  ) {
                     addLocation(i);
                  }
                  obstacleLeftFull = obstacle;
               }
               if (obstacle.posX === PosX.MIDDLE_LEFT) {
                  addLocation(i);
                  if (customIsLonger(obstacle, obstacleLeftFull)) obstacleLeftFull = obstacle;
                  if (customIsLonger(obstacle, obstacleRightFull)) obstacleRightFull = obstacle;
               }
               if (
                  obstacle.posX === PosX.MIDDLE_RIGHT &&
                  customIsLonger(obstacle, obstacleRightFull)
               ) {
                  if (
                     precalculated(obstacle)[PrecalculateKey.SECOND_TIME] >
                        precalculated(obstacleLeftFull)[PrecalculateKey.SECOND_TIME] -
                           params.recovery &&
                     precalculated(obstacle)[PrecalculateKey.SECOND_TIME] <
                        precalculated(obstacleLeftFull)[PrecalculateKey.SECOND_TIME] +
                           precalculated(obstacleLeftFull)[PrecalculateKey.DURATION_SECOND_TIME] +
                           params.recovery
                  ) {
                     addLocation(i);
                  }
                  obstacleRightFull = obstacle;
               }
            }
            if (obstacle.width === 1) {
               if (
                  obstacle.posX === PosX.MIDDLE_LEFT &&
                  customIsLonger(obstacle, obstacleLeftFull)
               ) {
                  if (
                     precalculated(obstacle)[PrecalculateKey.SECOND_TIME] >
                        precalculated(obstacleRightFull)[PrecalculateKey.SECOND_TIME] -
                           params.recovery &&
                     precalculated(obstacle)[PrecalculateKey.SECOND_TIME] <
                        precalculated(obstacleRightFull)[PrecalculateKey.SECOND_TIME] +
                           precalculated(obstacleRightFull)[PrecalculateKey.DURATION_SECOND_TIME] +
                           params.recovery
                  ) {
                     addLocation(i);
                  }
                  obstacleLeftFull = obstacle;
               }
               if (
                  obstacle.posX === PosX.MIDDLE_RIGHT &&
                  customIsLonger(obstacle, obstacleRightFull)
               ) {
                  if (
                     precalculated(obstacle)[PrecalculateKey.SECOND_TIME] >
                        precalculated(obstacleLeftFull)[PrecalculateKey.SECOND_TIME] -
                           params.recovery &&
                     precalculated(obstacle)[PrecalculateKey.SECOND_TIME] <
                        precalculated(obstacleLeftFull)[PrecalculateKey.SECOND_TIME] +
                           precalculated(obstacleLeftFull)[PrecalculateKey.DURATION_SECOND_TIME] +
                           params.recovery
                  ) {
                     addLocation(i);
                  }
                  obstacleRightFull = obstacle;
               }
            }
         }
      }

      if (!locations.length) return [];
      return [
         {
            id: 'centerObstacle.center',
            checkId: centerObstacleDefinition.id,
            code: 'center-obstacle',
            severity: 'error',
            message: [{ type: 'text', text: '2-wide center obstacle' }],
            numbers: [params.recovery],
            locations,
         },
      ];
   },
};
