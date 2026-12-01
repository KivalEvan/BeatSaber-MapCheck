import { PosX, PosY } from 'bsmap';
import { ICheckExecutor, ICheckResult, ILocationRef } from '../../types/checks/contracts';
import { centerObstacleDefinition, type ICenterObstacleParams } from './centerObstacle.definition';
import { PrecalculateKey, precalculated, type ObstacleTimeData } from '../../beatmap/precalculate';

type WallTiming = { precalculated: ObstacleTimeData };

const initialWall: WallTiming = {
   precalculated: {
      [PrecalculateKey.SECOND_TIME]: 0,
      [PrecalculateKey.DURATION_SECOND_TIME]: 0,
   },
};

function extendsPast(obstacle: WallTiming, previous: WallTiming): boolean {
   const current = precalculated(obstacle);
   const last = precalculated(previous);
   return (
      current[PrecalculateKey.SECOND_TIME] + current[PrecalculateKey.DURATION_SECOND_TIME] >
      last[PrecalculateKey.SECOND_TIME] + last[PrecalculateKey.DURATION_SECOND_TIME]
   );
}

function startsNear(obstacle: WallTiming, previous: WallTiming, recovery: number): boolean {
   const start = precalculated(obstacle)[PrecalculateKey.SECOND_TIME];
   const last = precalculated(previous);
   const lastStart = last[PrecalculateKey.SECOND_TIME];
   return (
      start > lastStart - recovery &&
      start < lastStart + last[PrecalculateKey.DURATION_SECOND_TIME] + recovery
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
      let obstacleLeftFull = initialWall;
      let obstacleRightFull = initialWall;
      const addLocation = (index: number) => {
         locations.push({ source: 'obstacle', index, beat: obstacles[index].time });
      };

      for (let i = 0; i < obstacles.length; i++) {
         if (signal.aborted) return [];

         const obstacle = obstacles[i];
         if (!(obstacle.posY < PosY.TOP && obstacle.height > 1)) continue;

         const { width, posX } = obstacle;
         if (width > 2 || (width === 2 && posX === PosX.MIDDLE_LEFT)) {
            addLocation(i);
            if (extendsPast(obstacle, obstacleLeftFull)) obstacleLeftFull = obstacle;
            if (extendsPast(obstacle, obstacleRightFull)) obstacleRightFull = obstacle;
         } else if (
            (width === 2 && posX === PosX.LEFT) ||
            (width === 1 && posX === PosX.MIDDLE_LEFT)
         ) {
            if (!extendsPast(obstacle, obstacleLeftFull)) continue;
            if (startsNear(obstacle, obstacleRightFull, params.recovery)) addLocation(i);
            obstacleLeftFull = obstacle;
         } else if ((width === 1 || width === 2) && posX === PosX.MIDDLE_RIGHT) {
            if (!extendsPast(obstacle, obstacleRightFull)) continue;
            if (startsNear(obstacle, obstacleLeftFull, params.recovery)) addLocation(i);
            obstacleRightFull = obstacle;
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
