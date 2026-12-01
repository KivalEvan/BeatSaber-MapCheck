import { EnvironmentName, EnvironmentV3Name, IndexFilterType, wrapper } from 'bsmap';
import { GroupTrackDefinitions } from 'bsmap/environment';
import {
   ICheckExecutor,
   ICheckResult,
   IGroupLocationRef,
   ILocationRef,
} from '../../types/checks/contracts';
import {
   invalidEventBoxDefinition,
   type IInvalidEventBoxParams,
} from './invalidEventBox.definition';

type EventBoxGroupSource =
   'lightColorEventBoxGroup' | 'lightRotationEventBoxGroup' | 'lightTranslationEventBoxGroup';

function toLocation(
   source: EventBoxGroupSource,
   index: number,
   group: wrapper.IWrapEventBoxGroup,
): ILocationRef {
   return { source, index, beat: group.time };
}

function processEventBoxGroups(
   groups: readonly wrapper.IWrapEventBoxGroup[],
   source: EventBoxGroupSource,
   definitions: (typeof GroupTrackDefinitions)[EnvironmentV3Name],
   eventListEBG: readonly number[],
   invalidIds: ILocationRef[],
   invalidFilters: IGroupLocationRef[],
   signal: AbortSignal,
): boolean {
   for (let index = 0; index < groups.length; index++) {
      if (signal.aborted) return false;

      const group = groups[index];
      const definition = definitions[group.id];
      if (!eventListEBG.includes(group.id) || !definition) {
         invalidIds.push(toLocation(source, index, group));
         continue;
      }
      for (let boxIndex = 0; boxIndex < group.boxes.length; boxIndex++) {
         const box = group.boxes[boxIndex];
         const filter = box.filter;
         if (
            filter.type === IndexFilterType.STEP_AND_OFFSET &&
            (filter.p0 < 0 || filter.p0 >= definition.count)
         ) {
            invalidFilters.push({
               group: toLocation(source, index, group),
               groupId: group.id,
               boxIndex,
               item: { source: 'eventBox', index: boxIndex, beat: group.time },
            });
         }
      }
   }
   return true;
}

export const invalidEventBoxExecutor: ICheckExecutor<IInvalidEventBoxParams> = {
   id: invalidEventBoxDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (context.target !== 'difficulty') {
         throw new Error('Invalid Event Box requires a difficulty beatmap.');
      }

      const environment: EnvironmentName = context.beatmap.environment;
      if (!GroupTrackDefinitions[environment as EnvironmentV3Name]) return [];

      const definitions = GroupTrackDefinitions[environment as EnvironmentV3Name]!;
      const eventListEBG = Object.keys(definitions).map(Number);
      const lightshow = context.beatmap.data.lightshow;
      const colorGroups = lightshow.lightColorEventBoxGroups;
      const rotationGroups = lightshow.lightRotationEventBoxGroups;
      const translationGroups = lightshow.lightTranslationEventBoxGroups;
      const invalidIds: ILocationRef[] = [];
      const invalidFilters: IGroupLocationRef[] = [];
      if (
         !processEventBoxGroups(
            colorGroups,
            'lightColorEventBoxGroup',
            definitions,
            eventListEBG,
            invalidIds,
            invalidFilters,
            signal,
         ) ||
         !processEventBoxGroups(
            rotationGroups,
            'lightRotationEventBoxGroup',
            definitions,
            eventListEBG,
            invalidIds,
            invalidFilters,
            signal,
         ) ||
         !processEventBoxGroups(
            translationGroups,
            'lightTranslationEventBoxGroup',
            definitions,
            eventListEBG,
            invalidIds,
            invalidFilters,
            signal,
         )
      )
         return [];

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
