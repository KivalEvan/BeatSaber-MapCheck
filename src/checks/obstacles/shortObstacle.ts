import { nearEqual, PosX, PosY } from 'bsmap';
import {
   ICheckExecutor,
   ICheckResult,
   IDifficultyCheckContext,
   ILocationRef,
} from '../../types/checks/contracts';
import { shortObstacleDefinition, type IShortObstacleParams } from './shortObstacle.definition';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';

function extendsPast(end: number, previousEnd: number | undefined, offset = 0): boolean {
   return previousEnd === undefined || end > previousEnd + offset;
}

const WALL_TIME_EPSILON = 0.000000001;

function trailingShortWalls(
   context: IDifficultyCheckContext,
   params: IShortObstacleParams,
   signal: AbortSignal,
): ICheckResult[] {
   const raw = context.beatmap.data.difficulty.obstacles;
   const ordered = context.beatmap.orderedDifficulty.obstacles;
   if (
      ordered.some(
         (wall) => !Number.isInteger(wall.posX) || !Number.isInteger(wall.width) || wall.width <= 0,
      )
   )
      return [
         {
            id: 'shortObstacle.unsupported-geometry',
            checkId: shortObstacleDefinition.id,
            code: 'unsupported-geometry',
            severity: 'warning',
            message: [
               { type: 'text', text: 'Review short walls with unsupported lane geometry in game' },
            ],
         },
      ];
   const indices = raw === ordered ? null : new Map(raw.map((wall, index) => [wall, index]));
   const legalEnd = Array<number>(4).fill(-Infinity);
   const anyEnd = Array<number>(4).fill(-Infinity);
   const locations: ILocationRef[] = [];
   let groupStart = 0;
   while (groupStart < ordered.length) {
      if (signal.aborted) return [];
      const start = precalculated(ordered[groupStart])[PrecalculateKey.SECOND_TIME];
      let groupEnd = groupStart + 1;
      while (
         groupEnd < ordered.length &&
         precalculated(ordered[groupEnd])[PrecalculateKey.SECOND_TIME] === start
      )
         groupEnd++;

      for (let index = groupStart; index < groupEnd; index++) {
         const obstacle = ordered[index];
         const duration = precalculated(obstacle)[PrecalculateKey.DURATION_SECOND_TIME];
         if (duration + WALL_TIME_EPSILON >= params.trailingMinDuration) continue;
         for (
            let lane = Math.max(0, obstacle.posX);
            lane < Math.min(4, obstacle.posX + obstacle.width);
            lane++
         ) {
            if (
               start - legalEnd[lane] > params.longWallGrace + WALL_TIME_EPSILON &&
               start - anyEnd[lane] > params.anyWallGrace + WALL_TIME_EPSILON
            ) {
               locations.push({
                  source: 'obstacle',
                  index: indices?.get(obstacle) ?? index,
                  beat: obstacle.time,
               });
               break;
            }
         }
      }
      // Simultaneous walls cannot serve as a preceding wall for one another.
      for (let index = groupStart; index < groupEnd; index++) {
         const obstacle = ordered[index];
         const duration = precalculated(obstacle)[PrecalculateKey.DURATION_SECOND_TIME];
         const end = start + duration;
         for (
            let lane = Math.max(0, obstacle.posX);
            lane < Math.min(4, obstacle.posX + obstacle.width);
            lane++
         ) {
            anyEnd[lane] = Math.max(anyEnd[lane], end);
            if (duration > params.trailingMinDuration + WALL_TIME_EPSILON)
               legalEnd[lane] = Math.max(legalEnd[lane], end);
         }
      }
      groupStart = groupEnd;
   }
   return locations.length
      ? [
           {
              id: 'shortObstacle.beatleader-duration',
              checkId: shortObstacleDefinition.id,
              code: 'beatleader-duration',
              severity: 'rank',
              message: [
                 {
                    type: 'text',
                    text: 'Short wall does not follow a preceding wall closely enough',
                 },
              ],
              locations,
           },
        ]
      : [];
}

export const shortObstacleExecutor: ICheckExecutor<IShortObstacleParams> = {
   id: shortObstacleDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (context.target !== 'difficulty') {
         throw new Error('<15ms Obstacle requires a difficulty beatmap.');
      }
      if (params.BeatLeader) return trailingShortWalls(context, params, signal);

      const locations: ILocationRef[] = [];
      const raw = context.beatmap.data.difficulty.obstacles;
      const obstacles = context.beatmap.orderedDifficulty.obstacles;
      const indices = raw === obstacles ? null : new Map(raw.map((wall, index) => [wall, index]));
      const fullEndBySide: (number | undefined)[] = [undefined, undefined];
      const halfEndBySide: (number | undefined)[] = [undefined, undefined];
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
            message: [
               { type: 'text', text: `Obstacle shorter than ${params.minDuration * 1000}ms` },
            ],
            locations,
         },
      ];
   },
};
