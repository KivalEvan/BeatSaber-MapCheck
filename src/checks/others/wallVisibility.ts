import { ObjectContainerType } from '../../beatmap/container';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import type { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { runTransitionalNote, type NoteResult } from '../notes/transitionalNoteResults';
import { wallVisibilityDefinition, type IWallVisibilityParams } from './wallVisibility.definition';
import type { ICheckArgs } from '../../types';

function candidates(
   args: ICheckArgs,
   _params: IWallVisibilityParams,
   signal: AbortSignal,
): NoteResult[] {
   const beatmap = args.beatmap;
   if (
      !beatmap.data.difficulty.obstacles.length ||
      beatmap.data.difficulty.rotationEvents.length ||
      beatmap.requirements?.some(
         (requirement) =>
            requirement === 'Mapping Extensions' || requirement === 'Noodle Extensions',
      )
   )
      return [];

   const walls = beatmap.orderedDifficulty.obstacles;
   const fullEnd = [-Infinity, -Infinity, -Infinity, -Infinity];
   const crouchEnd = [-Infinity, -Infinity, -Infinity, -Infinity];
   const values: object[] = [];
   let wallIndex = 0;
   for (const object of beatmap.noteContainer) {
      if (signal.aborted) return [];
      if (object.type === ObjectContainerType.ARC) continue;
      const data = precalculated(object.data);
      const seconds = data[PrecalculateKey.SECOND_TIME];
      while (
         wallIndex < walls.length &&
         precalculated(walls[wallIndex])[PrecalculateKey.SECOND_TIME] < seconds
      ) {
         const wall = walls[wallIndex++];
         const full = wall.posY === 0 && wall.height === 5;
         const crouch = wall.posY === 2 && wall.height === 3;
         if (
            (!full && !crouch) ||
            !Number.isInteger(wall.posX) ||
            !Number.isInteger(wall.width) ||
            wall.width <= 0 ||
            wall.duration <= 0
         )
            continue;
         const end =
            precalculated(wall)[PrecalculateKey.SECOND_TIME] +
            precalculated(wall)[PrecalculateKey.DURATION_SECOND_TIME];
         const laneEnds = full ? fullEnd : crouchEnd;
         for (
            let lane = Math.max(0, wall.posX);
            lane < Math.min(4, wall.posX + wall.width);
            lane++
         ) {
            laneEnds[lane] = Math.max(laneEnds[lane], end);
         }
      }
      const [x, y] = data[PrecalculateKey.POSITION];
      const lane = Math.round(x);
      // Boundary contacts and free-placement geometry require the rendered game view.
      if (lane < 0 || lane > 3 || Math.abs(x - lane) === 0.5 || y < 0 || y > 2) continue;
      if (seconds < fullEnd[lane] || (y === 2 && seconds < crouchEnd[lane]))
         values.push(object.data);
   }
   return values.length
      ? [
           {
              kind: 'time',
              code: 'overlap-candidate',
              severity: 'warning',
              label: 'Objects within a wall at hit time (review in game)',
              values,
           },
        ]
      : [];
}

export const wallVisibilityExecutor: ICheckExecutor<IWallVisibilityParams> = {
   id: wallVisibilityDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (context.target !== 'difficulty')
         throw new Error('Wall visibility requires a difficulty beatmap.');
      return runTransitionalNote(wallVisibilityDefinition.id, context, params, signal, candidates);
   },
};
