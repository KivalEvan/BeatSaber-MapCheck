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
   type PreparedObstacle,
   type PreparedArc,
   type PreparedChain,
} from '../../beatmap/precalculate';

type ObjectSource = readonly [
   tag: string,
   source: string,
   objects: readonly TimedObject[],
   eventTag?: string,
];

function output(
   code: string,
   label: string,
   locations: Pick<ICheckResult, 'locations' | 'groupLocations'>,
): ICheckResult {
   return {
      id: `outsidePlayable.${code}`,
      checkId: outsidePlayableDefinition.id,
      code,
      severity: 'error',
      message: [{ type: 'text', text: label }],
      ...locations,
   };
}

function objectLocations(
   [tag, source, objects]: ObjectSource,
   endTime: number | null,
   signal: AbortSignal,
): ICheckResult | undefined {
   const locations: ILocationRef[] = [];
   for (let index = 0; index < objects.length; index++) {
      if (signal.aborted) return undefined;
      const object = objects[index];
      if (endTime === null) {
         if (object.time < 0) locations.push({ source, index, beat: object.time });
      } else {
         const seconds = precalculated(object)[PrecalculateKey.SECOND_TIME];
         if (seconds > endTime) locations.push({ source, index, beat: object.time, seconds });
      }
   }
   if (!locations.length) return undefined;
   if (endTime === null)
      return output(`${source}-before-start`, `${tag}(s) before start time`, { locations });
   const afterTag = source === 'fxEventBoxGroup' ? 'FX Event' : tag;
   return output(`${source}-after-end`, `${afterTag}(s) after end time`, { locations });
}

function glsObjectAfterTime(
   tag: string,
   source: string,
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
            const seconds = precalculated(item)[PrecalculateKey.SECOND_TIME];
            if (seconds > endTime) {
               groupLocations.push({
                  group: { source, index: groupIndex, beat: group.time },
                  groupId: group.id,
                  boxIndex,
                  item: {
                     source: 'eventBoxEvent',
                     index: itemIndex,
                     beat: item.time,
                     seconds,
                  },
               });
            }
         }
      }
   }
   return groupLocations.length
      ? output(`${source}-event-after-end`, `${tag}(s) after end time`, { groupLocations })
      : undefined;
}

function objectEndAfterTime(
   tag: string,
   source: 'obstacle' | 'arc' | 'chain',
   objects: readonly (PreparedObstacle | PreparedArc | PreparedChain)[],
   endTime: number,
   signal: AbortSignal,
): ICheckResult | undefined {
   const locations: ILocationRef[] = [];
   for (const [index, object] of objects.entries()) {
      if (signal.aborted) return undefined;
      const data = precalculated(object);
      const start = data[PrecalculateKey.SECOND_TIME];
      const end =
         'duration' in object
            ? start + precalculated(object)[PrecalculateKey.DURATION_SECOND_TIME]
            : precalculated(object)[PrecalculateKey.TAIL_SECOND_TIME];
      if (start <= endTime && end > endTime) {
         locations.push({ source, index, beat: object.time, seconds: start });
      }
   }
   return locations.length
      ? output(`${source}-end-after-end`, `${tag}(s) end after song end`, { locations })
      : undefined;
}

export const outsidePlayableExecutor: ICheckExecutor<IOutsidePlayableParams> = {
   id: outsidePlayableDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (context.target !== 'difficulty')
         throw new Error('Outside Playable Object requires a difficulty beatmap.');
      const duration = context.audioDuration;
      const difficulty = context.beatmap.data.difficulty;
      const lightshow = context.beatmap.data.lightshow;
      const lightshowGroups = [
         [
            'Light Color Event Box Group',
            'lightColorEventBoxGroup',
            lightshow.lightColorEventBoxGroups,
            'Light Color Event',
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
            'Light Translation Event',
         ],
         ['FX Event Box Group', 'fxEventBoxGroup', lightshow.fxEventBoxGroups, 'FX Event'],
      ] as const;
      const sources: readonly ObjectSource[] = [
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
         ...lightshowGroups,
      ];
      const results: ICheckResult[] = [];
      for (const source of sources) {
         if (signal.aborted) return [];
         const result = objectLocations(source, null, signal);
         if (result) results.push(result);
      }
      if (duration === null) return results;
      for (const source of sources) {
         if (signal.aborted) return [];
         const result = objectLocations(source, duration, signal);
         if (result) results.push(result);
      }
      for (const [tag, source, objects] of [
         ['Obstacle', 'obstacle', difficulty.obstacles],
         ['Arc', 'arc', difficulty.arcs],
         ['Chain', 'chain', difficulty.chains],
      ] as const) {
         if (signal.aborted) return [];
         const result = objectEndAfterTime(tag, source, objects, duration, signal);
         if (result) results.push(result);
      }
      for (const [tag, source, groups, eventTag = tag] of lightshowGroups) {
         if (signal.aborted) return [];
         const result = glsObjectAfterTime(eventTag, source, groups, duration, signal);
         if (result) results.push(result);
      }
      return results;
   },
};
