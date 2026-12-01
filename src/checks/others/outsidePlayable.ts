import {
   ICheckExecutor,
   ICheckResult,
   IGroupLocationRef,
   ILocationRef,
} from '../../types/checks/contracts';
import {
   outsidePlayableDefinition,
   type IOutsidePlayableParams,
} from './outsidePlayable.definition';
import {
   PrecalculateKey,
   precalculated,
   type TimedObject,
   type PreparedEventBoxGroup,
} from '../../beatmap/precalculate';

type Source =
   | 'colorNote'
   | 'bombNote'
   | 'obstacle'
   | 'arc'
   | 'chain'
   | 'rotationEvent'
   | 'njsEvent'
   | 'basicEvent'
   | 'colorBoostEvent'
   | 'waypoint'
   | 'lightColorEventBoxGroup'
   | 'lightRotationEventBoxGroup'
   | 'lightTranslationEventBoxGroup'
   | 'fxEventBoxGroup';
type GroupSource = Extract<Source, `${string}EventBoxGroup`>;

function output(code: string, label: string, locations: ILocationRef[]): ICheckResult {
   return {
      id: `outsidePlayable.${code}`,
      checkId: outsidePlayableDefinition.id,
      code,
      severity: 'error',
      message: [{ type: 'text', text: label }],
      locations,
   };
}

function objectBeforeTime(
   tag: string,
   source: Source,
   objects: readonly TimedObject[],
   signal: AbortSignal,
): ICheckResult | undefined {
   const locations: ILocationRef[] = [];
   for (let index = 0; index < objects.length; index++) {
      if (signal.aborted) return undefined;
      const object = objects[index];
      if (object.time < 0) locations.push({ source, index, beat: object.time });
   }
   return locations.length
      ? output(`${source}-before-start`, `${tag}(s) before start time`, locations)
      : undefined;
}

function objectAfterTime(
   tag: string,
   source: Source,
   objects: readonly TimedObject[],
   endTime: number,
   signal: AbortSignal,
): ICheckResult | undefined {
   const locations: ILocationRef[] = [];
   for (let index = 0; index < objects.length; index++) {
      if (signal.aborted) return undefined;
      const object = objects[index];
      if (precalculated(object)[PrecalculateKey.SECOND_TIME] > endTime) {
         locations.push({
            source,
            index,
            beat: object.time,
            seconds: precalculated(object)[PrecalculateKey.SECOND_TIME],
         });
      }
   }
   return locations.length
      ? output(`${source}-after-end`, `${tag}(s) after end time`, locations)
      : undefined;
}

function glsObjectAfterTime(
   tag: string,
   source: GroupSource,
   groups: readonly PreparedEventBoxGroup[],
   endTime: number,
   signal: AbortSignal,
): ICheckResult | undefined {
   const groupLocations: IGroupLocationRef[] = [];
   for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
      if (signal.aborted) return undefined;
      const group = groups[groupIndex];
      for (let boxIndex = 0; boxIndex < group.boxes.length; boxIndex++) {
         const box = group.boxes[boxIndex];
         for (let itemIndex = 0; itemIndex < box.events.length; itemIndex++) {
            if (signal.aborted) return undefined;
            const item = box.events[itemIndex];
            if (precalculated(item)[PrecalculateKey.SECOND_TIME] > endTime) {
               groupLocations.push({
                  group: { source, index: groupIndex, beat: group.time },
                  groupId: group.id,
                  boxIndex,
                  item: {
                     source: 'eventBoxEvent',
                     index: itemIndex,
                     beat: item.time,
                     seconds: precalculated(item)[PrecalculateKey.SECOND_TIME],
                  },
               });
            }
         }
      }
   }
   return groupLocations.length
      ? {
           id: `outsidePlayable.${source}-event-after-end`,
           checkId: outsidePlayableDefinition.id,
           code: `${source}-event-after-end`,
           severity: 'error',
           message: [{ type: 'text', text: `${tag}(s) after end time` }],
           groupLocations,
        }
      : undefined;
}

export const outsidePlayableExecutor: ICheckExecutor<IOutsidePlayableParams> = {
   id: outsidePlayableDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (context.target !== 'difficulty')
         throw new Error('Outside Playable Object requires a difficulty beatmap.');
      const duration = context.audioDuration;
      if (!duration) return [];
      const difficulty = context.beatmap.data.difficulty;
      const lightshow = context.beatmap.data.lightshow;
      const before: readonly [string, Source, readonly TimedObject[]][] = [
         ['Note', 'colorNote', difficulty.colorNotes],
         ['Bomb', 'bombNote', difficulty.bombNotes],
         ['Obstacle', 'obstacle', difficulty.obstacles],
         ['Arc', 'arc', difficulty.arcs],
         ['Chain', 'chain', difficulty.chains],
         ['Rotation Event', 'rotationEvent', difficulty.rotationEvents],
         ['NJS Event', 'njsEvent', difficulty.njsEvents],
         ['Basic Event', 'basicEvent', lightshow.basicEvents],
         ['Color Boost Event', 'colorBoostEvent', lightshow.colorBoostEvents],
         ['Waypoint', 'waypoint', lightshow.waypoints],
         [
            'Light Color Event Box Group',
            'lightColorEventBoxGroup',
            lightshow.lightColorEventBoxGroups,
         ],
         [
            'Light Rotation Event Box Group',
            'lightRotationEventBoxGroup',
            lightshow.lightRotationEventBoxGroups,
         ],
         [
            'Light Translation Event Box Group',
            'lightTranslationEventBoxGroup',
            lightshow.lightTranslationEventBoxGroups,
         ],
         ['FX Event Box Group', 'fxEventBoxGroup', lightshow.fxEventBoxGroups],
      ];
      const after: readonly [string, Source, readonly TimedObject[]][] = [
         ...before.slice(0, 10),
         [
            'Light Color Event Box Group',
            'lightColorEventBoxGroup',
            lightshow.lightColorEventBoxGroups,
         ],
         [
            'Light Rotation Event Box Group',
            'lightRotationEventBoxGroup',
            lightshow.lightRotationEventBoxGroups,
         ],
         [
            'Light Translation Event Box Group',
            'lightTranslationEventBoxGroup',
            lightshow.lightTranslationEventBoxGroups,
         ],
         ['FX Event', 'fxEventBoxGroup', lightshow.fxEventBoxGroups],
      ];
      const results: ICheckResult[] = [];
      for (const [tag, source, objects] of before) {
         if (signal.aborted) return [];
         const result = objectBeforeTime(tag, source, objects, signal);
         if (result) results.push(result);
      }
      for (const [tag, source, objects] of after) {
         if (signal.aborted) return [];
         const result = objectAfterTime(tag, source, objects, duration, signal);
         if (result) results.push(result);
      }
      for (const [tag, source, groups] of [
         ['Light Color Event', 'lightColorEventBoxGroup', lightshow.lightColorEventBoxGroups],
         [
            'Light Rotation Event Box Group',
            'lightRotationEventBoxGroup',
            lightshow.lightRotationEventBoxGroups,
         ],
         [
            'Light Translation Event',
            'lightTranslationEventBoxGroup',
            lightshow.lightTranslationEventBoxGroups,
         ],
         ['FX Event', 'fxEventBoxGroup', lightshow.fxEventBoxGroups],
      ] as const) {
         if (signal.aborted) return [];
         const result = glsObjectAfterTime(tag, source, groups, duration, signal);
         if (result) results.push(result);
      }
      return results;
   },
};
