import {
   hasMappingExtensionsArc,
   hasMappingExtensionsBombNote,
   hasMappingExtensionsChain,
   hasMappingExtensionsNote,
   hasMappingExtensionsObstacleV2,
   hasMappingExtensionsObstacleV3,
   isInverseSlider,
   isNegativeValueObstacle,
   isValidEventType,
   isZeroValueObstacle,
   wrapper,
} from 'bsmap';
import { ICheckExecutor, ICheckResult, ILocationRef } from '../../types/checks/contracts';
import { invalidObjectDefinition, type IInvalidObjectParams } from './invalidObject.definition';

function isValidBaseNote(obj: wrapper.IWrapBaseNote): boolean {
   return obj.direction >= 0 && obj.direction <= 8;
}
function allValid<T>(
   values: readonly T[],
   predicate: (value: T, signal: AbortSignal) => boolean,
   signal: AbortSignal,
): boolean {
   for (const value of values) {
      if (signal.aborted || !predicate(value, signal)) return false;
   }
   return true;
}
function isValidGridNote(obj: wrapper.IWrapColorNote | wrapper.IWrapBombNote): boolean {
   return isValidBaseNote(obj) && obj.posX >= 0 && obj.posX <= 3 && obj.posY >= 0 && obj.posY <= 2;
}
function isValidObstacle(obj: wrapper.IWrapObstacle): boolean {
   return !isZeroValueObstacle(obj) && !isNegativeValueObstacle(obj);
}
function isValidArc(obj: wrapper.IWrapArc): boolean {
   return (
      isValidBaseNote(obj) &&
      !(
         isInverseSlider(obj) ||
         obj.posX < 0 ||
         obj.posX > 3 ||
         obj.tailPosX < 0 ||
         obj.tailPosX > 3 ||
         (obj.posX === obj.tailPosX && obj.posY === obj.tailPosY && obj.time === obj.tailTime)
      )
   );
}
function isValidChain(obj: wrapper.IWrapChain): boolean {
   return (
      isValidBaseNote(obj) &&
      !isInverseSlider(obj) &&
      obj.posY >= 0 &&
      obj.posY <= 2 &&
      obj.tailPosY >= 0 &&
      obj.tailPosY <= 2
   );
}
function isValidRotationEvent(obj: wrapper.IWrapRotationEvent): boolean {
   return obj.executionTime === 0 || obj.executionTime === 1;
}
function isValidWaypoint(obj: wrapper.IWrapWaypoint): boolean {
   return obj.direction >= 0 && obj.direction <= 9 && obj.direction !== (8 as 0);
}
function isValidBasicEvent(obj: wrapper.IWrapBasicEvent): boolean {
   return isValidEventType(obj.type);
}
function isValidLightColorEvent(obj: wrapper.IWrapLightColorEvent): boolean {
   return (
      (obj.previous === 0 || obj.previous === 1) &&
      obj.easing >= -1 &&
      obj.easing <= 103 &&
      obj.color >= -1 &&
      obj.color <= 2 &&
      obj.brightness >= 0 &&
      obj.frequency >= 0
   );
}
function isValidLightColorEventBox(
   obj: wrapper.IWrapLightColorEventBox,
   signal: AbortSignal,
): boolean {
   return (
      allValid(obj.events, isValidLightColorEvent, signal) &&
      (obj.brightnessDistributionType === 1 || obj.brightnessDistributionType === 2) &&
      (obj.affectFirst === 0 || obj.affectFirst === 1)
   );
}
function isValidLightRotationEvent(obj: wrapper.IWrapLightRotationEvent): boolean {
   return (
      (obj.previous === 0 || obj.previous === 1) &&
      obj.easing >= -1 &&
      obj.easing <= 103 &&
      obj.loop >= 0 &&
      obj.direction >= 0 &&
      obj.direction <= 2
   );
}
function isValidLightRotationEventBox(
   obj: wrapper.IWrapLightRotationEventBox,
   signal: AbortSignal,
): boolean {
   return (
      allValid(obj.events, isValidLightRotationEvent, signal) &&
      (obj.rotationDistributionType === 1 || obj.rotationDistributionType === 2) &&
      (obj.axis === 0 || obj.axis === 1 || obj.axis === 2) &&
      (obj.flip === 0 || obj.flip === 1) &&
      (obj.affectFirst === 0 || obj.affectFirst === 1)
   );
}
type EasingEvent = Pick<wrapper.IWrapLightTranslationEvent, 'previous' | 'easing'>;
function isValidEasingEvent(obj: EasingEvent): boolean {
   return (obj.previous === 0 || obj.previous === 1) && obj.easing >= -1 && obj.easing <= 103;
}
function isValidLightTranslationEventBox(
   obj: wrapper.IWrapLightTranslationEventBox,
   signal: AbortSignal,
): boolean {
   return (
      allValid(obj.events, isValidEasingEvent, signal) &&
      (obj.gapDistributionType === 1 || obj.gapDistributionType === 2) &&
      (obj.axis === 0 || obj.axis === 1 || obj.axis === 2) &&
      (obj.flip === 0 || obj.flip === 1) &&
      (obj.affectFirst === 0 || obj.affectFirst === 1)
   );
}
function isValidFxEventBox(obj: wrapper.IWrapFxEventBox, signal: AbortSignal): boolean {
   return (
      allValid(obj.events, isValidEasingEvent, signal) &&
      (obj.fxDistributionType === 1 || obj.fxDistributionType === 2) &&
      (obj.affectFirst === 0 || obj.affectFirst === 1)
   );
}

function result(code: string, label: string, locations: ILocationRef[]): ICheckResult {
   return {
      id: `invalidObject.${code}`,
      checkId: invalidObjectDefinition.id,
      code,
      severity: 'error',
      message: [{ type: 'text', text: label }],
      locations,
   };
}

const outputOrder: Readonly<Record<string, number>> = {
   note: 0,
   bomb: 1,
   arc: 2,
   chain: 3,
   obstacle: 4,
   'rotation-event': 5,
   waypoint: 6,
   event: 7,
   'light-color-event': 8,
   'light-rotation-event': 9,
   'light-translation-event': 10,
   'fx-event': 11,
};

export const invalidObjectExecutor: ICheckExecutor<IInvalidObjectParams> = {
   id: invalidObjectDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (context.target !== 'difficulty')
         throw new Error('Invalid Object requires a difficulty beatmap.');
      const difficulty = context.beatmap.data.difficulty;
      const lightshow = context.beatmap.data.lightshow;
      const requirements = context.beatmap.info.customData._requirements;
      const noMappingExtensions = !requirements?.includes('Mapping Extensions');
      const noodleExtensions = requirements?.includes('Noodle Extensions');
      const results: ICheckResult[] = [];
      function appendInvalid<T extends wrapper.IWrapBaseObject>(
         source: string,
         code: string,
         label: string,
         values: readonly T[],
         valid: (value: T, signal: AbortSignal) => boolean,
      ): boolean {
         const locations: ILocationRef[] = [];
         for (let index = 0; index < values.length; index++) {
            if (signal.aborted) return false;
            const value = values[index];
            if (!valid(value, signal)) locations.push({ source, index, beat: value.time });
         }
         if (signal.aborted) return false;
         if (locations.length) results.push(result(code, label, locations));
         return true;
      }

      if (noMappingExtensions) {
         const invalidNoodleObstacle =
            noodleExtensions &&
            (context.beatmap.rawVersion === 2
               ? hasMappingExtensionsObstacleV2
               : hasMappingExtensionsObstacleV3);
         const validObstacle = invalidNoodleObstacle
            ? (value: wrapper.IWrapObstacle) => !invalidNoodleObstacle(value)
            : isValidObstacle;
         if (
            !appendInvalid(
               'colorNote',
               'note',
               'Invalid note',
               difficulty.colorNotes,
               noodleExtensions ? (note) => !hasMappingExtensionsNote(note) : isValidGridNote,
            ) ||
            !appendInvalid(
               'obstacle',
               'obstacle',
               'Invalid obstacle',
               difficulty.obstacles,
               validObstacle,
            ) ||
            !appendInvalid(
               'bombNote',
               'bomb',
               'Invalid bomb',
               difficulty.bombNotes,
               noodleExtensions ? (bomb) => !hasMappingExtensionsBombNote(bomb) : isValidGridNote,
            ) ||
            !appendInvalid(
               'arc',
               'arc',
               'Invalid arc',
               difficulty.arcs,
               noodleExtensions ? (arc) => !hasMappingExtensionsArc(arc) : isValidArc,
            ) ||
            !appendInvalid(
               'chain',
               'chain',
               'Invalid chain',
               difficulty.chains,
               noodleExtensions ? (chain) => !hasMappingExtensionsChain(chain) : isValidChain,
            ) ||
            (!noodleExtensions &&
               !appendInvalid(
                  'rotationEvent',
                  'rotation-event',
                  'Invalid rotation event',
                  difficulty.rotationEvents,
                  isValidRotationEvent,
               ))
         )
            return [];
      }
      if (
         !appendInvalid(
            'waypoint',
            'waypoint',
            'Invalid waypoint',
            lightshow.waypoints,
            isValidWaypoint,
         ) ||
         !appendInvalid(
            'basicEvent',
            'event',
            'Invalid event',
            lightshow.basicEvents,
            isValidBasicEvent,
         ) ||
         !appendInvalid(
            'lightColorEventBoxGroup',
            'light-color-event',
            'Invalid light color event',
            lightshow.lightColorEventBoxGroups,
            (group, signal) => allValid(group.boxes, isValidLightColorEventBox, signal),
         ) ||
         !appendInvalid(
            'lightRotationEventBoxGroup',
            'light-rotation-event',
            'Invalid light rotation event',
            lightshow.lightRotationEventBoxGroups,
            (group, signal) => allValid(group.boxes, isValidLightRotationEventBox, signal),
         ) ||
         !appendInvalid(
            'lightTranslationEventBoxGroup',
            'light-translation-event',
            'Invalid light translation event',
            lightshow.lightTranslationEventBoxGroups,
            (group, signal) => allValid(group.boxes, isValidLightTranslationEventBox, signal),
         ) ||
         !appendInvalid(
            'fxEventBoxGroup',
            'fx-event',
            'Invalid FX event',
            lightshow.fxEventBoxGroups,
            (group, signal) => allValid(group.boxes, isValidFxEventBox, signal),
         )
      )
         return [];
      results.sort((a, b) => outputOrder[a.code] - outputOrder[b.code]);
      return results;
   },
};
