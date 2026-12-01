import { nearEqual, PosX, PosY } from 'bsmap';
import { ICheckExecutor, ICheckResult, ILocationRef } from '../../types/checks/contracts';
import { shortObstacleDefinition, type IShortObstacleParams } from './shortObstacle.definition';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';

function extendsPast(end: number, previousEnd: number, offset = 0): boolean {
   return end > previousEnd + offset;
}

export const shortObstacleExecutor: ICheckExecutor<IShortObstacleParams> = {
   id: shortObstacleDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (context.target !== 'difficulty') {
         throw new Error('<15ms Obstacle requires a difficulty beatmap.');
      }

      const locations: ILocationRef[] = [];
      const obstacles = context.beatmap.data.difficulty.obstacles;
      const fullEndBySide = [0, 0];
      const halfEndBySide = [0, 0];
      const addLocation = (index: number) => {
         locations.push({ source: 'obstacle', index, beat: obstacles[index].time });
      };

      for (let i = 0; i < obstacles.length; i++) {
         if (signal.aborted) return [];

         const obstacle = obstacles[i];
         const prepared = precalculated(obstacle);
         const wallDuration = prepared[PrecalculateKey.DURATION_SECOND_TIME];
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
         if (!left && !right) continue;

         const wallEnd = prepared[PrecalculateKey.SECOND_TIME] + wallDuration;
         const previousBySide = fullHeight ? fullEndBySide : halfEndBySide;
         for (let side = 0; side < 2; side++) {
            if (side === 0 ? !left : !right) continue;
            const previousEnd = previousBySide[side];
            if (!extendsPast(wallEnd, previousEnd)) continue;
            if (
               wallDuration < params.minDuration &&
               (fullHeight ||
                  (extendsPast(wallEnd, fullEndBySide[side], params.minDuration) &&
                     extendsPast(wallEnd, previousEnd, params.minDuration)))
            )
               addLocation(i);
            previousBySide[side] = wallEnd;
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
