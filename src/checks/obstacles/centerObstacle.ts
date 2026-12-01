import { PosX, PosY } from 'bsmap';
import { ICheckExecutor, ICheckResult, ILocationRef } from '../../types/checks/contracts';
import { centerObstacleDefinition, type ICenterObstacleParams } from './centerObstacle.definition';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';

export const centerObstacleExecutor: ICheckExecutor<ICenterObstacleParams> = {
   id: centerObstacleDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (context.target !== 'difficulty') {
         throw new Error('2-wide Center Obstacle requires a difficulty beatmap.');
      }

      const raw = context.beatmap.data.difficulty.obstacles;
      const obstacles = context.beatmap.orderedDifficulty.obstacles;
      const indices = raw === obstacles ? null : new Map(raw.map((wall, index) => [wall, index]));
      const locations: ILocationRef[] = [];
      const starts = [0, 0];
      const ends: (number | undefined)[] = [undefined, undefined];
      const addLocation = (index: number) => {
         const obstacle = obstacles[index];
         locations.push({
            source: 'obstacle',
            index: indices?.get(obstacle) ?? index,
            beat: obstacle.time,
         });
      };

      for (let i = 0; i < obstacles.length; i++) {
         if (signal.aborted) return [];

         const obstacle = obstacles[i];
         if (!(obstacle.posY < PosY.TOP && obstacle.height > 1)) continue;

         const { width, posX } = obstacle;
         const wide = width > 2 || (width === 2 && posX === PosX.MIDDLE_LEFT);
         const firstSide =
            wide ||
            (width === 2 && posX === PosX.LEFT) ||
            (width === 1 && posX === PosX.MIDDLE_LEFT)
               ? 0
               : (width === 1 || width === 2) && posX === PosX.MIDDLE_RIGHT
                 ? 1
                 : -1;
         if (firstSide < 0) continue;
         if (wide) addLocation(i);

         const timing = precalculated(obstacle);
         const start = timing[PrecalculateKey.SECOND_TIME];
         const end = start + timing[PrecalculateKey.DURATION_SECOND_TIME];
         for (let side = firstSide, lastSide = wide ? 1 : firstSide; side <= lastSide; side++) {
            const previousEnd = ends[side];
            if (previousEnd !== undefined && !(end > previousEnd)) continue;
            const other = 1 - side;
            const otherEnd = ends[other];
            if (
               !wide &&
               otherEnd !== undefined &&
               start > starts[other] - params.recovery &&
               start < otherEnd + params.recovery
            ) {
               addLocation(i);
            }
            starts[side] = start;
            ends[side] = end;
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
