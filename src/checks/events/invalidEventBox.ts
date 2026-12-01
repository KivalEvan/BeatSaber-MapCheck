import { EnvironmentV3Name, IndexFilterType } from 'bsmap';
import { GroupTrackDefinitions } from 'bsmap/environment';
import type {
   ICheckExecutor,
   ICheckResult,
   IGroupLocationRef,
   ILocationRef,
} from '../../types/checks/contracts';
import {
   invalidEventBoxDefinition,
   type IInvalidEventBoxParams,
} from './invalidEventBox.definition';

export const invalidEventBoxExecutor: ICheckExecutor<IInvalidEventBoxParams> = {
   id: invalidEventBoxDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (context.target !== 'difficulty') {
         throw new Error('Invalid Event Box requires a difficulty beatmap.');
      }

      const { environment } = context.beatmap;
      const definitions = GroupTrackDefinitions[environment as EnvironmentV3Name];
      if (!definitions) return [];

      const lightshow = context.beatmap.data.lightshow;

      const invalidIds: ILocationRef[] = [];
      const invalidFilters: IGroupLocationRef[] = [];
      const groupsBySource = [
         ['lightColorEventBoxGroup', lightshow.lightColorEventBoxGroups],
         ['lightRotationEventBoxGroup', lightshow.lightRotationEventBoxGroups],
         ['lightTranslationEventBoxGroup', lightshow.lightTranslationEventBoxGroups],
      ] as const;
      for (const [source, groups] of groupsBySource) {
         for (let index = 0; index < groups.length; index++) {
            if (signal.aborted) return [];

            const group = groups[index];
            const { id } = group;
            const definition = definitions[id];
            if (!Number.isInteger(id) || !Object.hasOwn(definitions, id) || !definition) {
               invalidIds.push({ source, index, beat: group.time });
               continue;
            }

            for (let boxIndex = 0; boxIndex < group.boxes.length; boxIndex++) {
               const filter = group.boxes[boxIndex].filter;
               if (
                  filter.type === IndexFilterType.STEP_AND_OFFSET &&
                  (filter.p0 < 0 || filter.p0 >= definition.count)
               ) {
                  invalidFilters.push({
                     group: { source, index, beat: group.time },
                     groupId: id,
                     boxIndex,
                     item: { source: 'eventBox', index: boxIndex, beat: group.time },
                  });
               }
            }
         }
      }

      const results: ICheckResult[] = [];
      if (invalidIds.length) {
         results.push({
            id: 'invalidEventBox.group-id',
            checkId: invalidEventBoxDefinition.id,
            code: 'invalid-group-id',
            severity: 'error',
            message: [{ type: 'text', text: 'Invalid event box group ID' }],
            locations: invalidIds,
         });
      }
      if (invalidFilters.length) {
         results.push({
            id: 'invalidEventBox.filter',
            checkId: invalidEventBoxDefinition.id,
            code: 'invalid-filter',
            severity: 'error',
            message: [{ type: 'text', text: 'Invalid event box filter' }],
            groupLocations: invalidFilters,
         });
      }
      return results;
   },
};
