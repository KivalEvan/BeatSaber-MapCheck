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
      const fullBySide = [emptyObstacle(), emptyObstacle()];
      const halfBySide = [emptyObstacle(), emptyObstacle()];
      const addLocation = (index: number) => {
         locations.push({ source: 'obstacle', index, beat: obstacles[index].time });
      };

      for (let i = 0; i < obstacles.length; i++) {
         if (signal.aborted) return [];

         const obstacle = obstacles[i];
         const wallDuration = precalculated(obstacle)[PrecalculateKey.DURATION_SECOND_TIME];
         if (nearEqual(wallDuration, 0)) {
            addLocation(i);
            continue;
         }
         if (!(obstacle.height > 2)) continue;
         const fullHeight = obstacle.posY === PosY.BOTTOM;
         if (!fullHeight && !(obstacle.posY === PosY.TOP && wallDuration > 0)) continue;

         const { posX, width } = obstacle;
         const bothSides = width > 2 || (width > 1 && posX === PosX.MIDDLE_LEFT);
         const left =
            bothSides ||
            (width === 2 && posX === PosX.LEFT) ||
            (width === 1 && posX === PosX.MIDDLE_LEFT);
         const right = bothSides || ((width === 1 || width === 2) && posX === PosX.MIDDLE_RIGHT);
         const previousBySide = fullHeight ? fullBySide : halfBySide;
         for (let side = 0; side < 2; side++) {
            if (side === 0 ? !left : !right) continue;
            const previous = previousBySide[side];
            if (!customIsLonger(obstacle, previous)) continue;
            if (
               wallDuration < params.minDuration &&
               (fullHeight ||
                  (customIsLonger(obstacle, fullBySide[side], params.minDuration) &&
                     customIsLonger(obstacle, previous, params.minDuration)))
            )
               addLocation(i);
            previousBySide[side] = obstacle;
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
