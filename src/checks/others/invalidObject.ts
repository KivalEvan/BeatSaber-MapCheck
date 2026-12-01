import {
   hasMappingExtensionsArc,
   hasMappingExtensionsBombNote,
   hasMappingExtensionsChain,
   hasMappingExtensionsNote,
   hasMappingExtensionsObstacleV2,
   hasMappingExtensionsObstacleV3,
   isBlueNoteColor,
   isInverseSlider,
   isNegativeValueObstacle,
   isRedNoteColor,
   isValidEventType,
   isZeroValueObstacle,
   wrapper,
} from 'bsmap';
import { ICheckExecutor, ICheckResult, ILocationRef } from '../../types/checks/contracts';
import { invalidObjectDefinition, type IInvalidObjectParams } from './invalidObject.definition';
import { textCheckResult } from '../textCheckResult';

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
      isValidEasingEvent(obj) &&
      obj.color >= -1 &&
      obj.color <= 2 &&
      obj.brightness >= 0 &&
      obj.frequency >= 0
   );
}
function isValidLightRotationEvent(obj: wrapper.IWrapLightRotationEvent): boolean {
   return isValidEasingEvent(obj) && obj.loop >= 0 && obj.direction >= 0 && obj.direction <= 2;
}
type EasingEvent = Pick<wrapper.IWrapLightTranslationEvent, 'previous' | 'easing'>;
function isValidEasingEvent(obj: EasingEvent): boolean {
   return (obj.previous === 0 || obj.previous === 1) && obj.easing >= -1 && obj.easing <= 103;
}

function isValidDirectionalBox(obj: Pick<wrapper.IWrapLightRotationEventBox, 'axis' | 'flip'>) {
   return (
      (obj.axis === 0 || obj.axis === 1 || obj.axis === 2) && (obj.flip === 0 || obj.flip === 1)
   );
}

function eventBoxGroupValidator<Event, DistributionKey extends string, ExtraFields = unknown>(
   validEvent: (event: Event) => boolean,
   distributionKey: DistributionKey,
   validExtra?: (box: ExtraFields) => boolean,
) {
   type Box = { events: readonly Event[]; affectFirst: number } & Record<DistributionKey, number> &
      ExtraFields;
   const validBox = (box: Box, signal: AbortSignal): boolean =>
      allValid(box.events, validEvent, signal) &&
      (box[distributionKey] === 1 || box[distributionKey] === 2) &&
      (!validExtra || validExtra(box)) &&
      (box.affectFirst === 0 || box.affectFirst === 1);
   return (group: { boxes: readonly Box[] }, signal: AbortSignal): boolean =>
      allValid(group.boxes, validBox, signal);
}

const validColorGroup = eventBoxGroupValidator(
   isValidLightColorEvent,
   'brightnessDistributionType',
);
const validRotationGroup = eventBoxGroupValidator(
   isValidLightRotationEvent,
   'rotationDistributionType',
   isValidDirectionalBox,
);
const validTranslationGroup = eventBoxGroupValidator(
   isValidEasingEvent,
   'gapDistributionType',
   isValidDirectionalBox,
);
const validFxGroup = eventBoxGroupValidator(isValidEasingEvent, 'fxDistributionType');

const invalidObjects = {
   note: ['colorNote', 'Invalid note'],
   bomb: ['bombNote', 'Invalid bomb'],
   arc: ['arc', 'Invalid arc'],
   chain: ['chain', 'Invalid chain'],
   obstacle: ['obstacle', 'Invalid obstacle'],
   'rotation-event': ['rotationEvent', 'Invalid rotation event'],
   waypoint: ['waypoint', 'Invalid waypoint'],
   event: ['basicEvent', 'Invalid event'],
   'light-color-event': ['lightColorEventBoxGroup', 'Invalid light color event'],
   'light-rotation-event': ['lightRotationEventBoxGroup', 'Invalid light rotation event'],
   'light-translation-event': ['lightTranslationEventBoxGroup', 'Invalid light translation event'],
   'fx-event': ['fxEventBoxGroup', 'Invalid FX event'],
   'note-saber': ['colorNote', 'Unsupported saber color'],
   'arc-saber': ['arc', 'Unsupported saber color'],
   'chain-saber': ['chain', 'Unsupported saber color'],
} as const;

type InvalidObjectCode = keyof typeof invalidObjects;
const outputOrder = Object.fromEntries(
   Object.keys(invalidObjects).map((code, index) => [code, index]),
);

function result(code: string, label: string, locations: ILocationRef[]): ICheckResult {
   return textCheckResult(invalidObjectDefinition.id, code, 'error', label, { locations });
}

export const invalidObjectExecutor: ICheckExecutor<IInvalidObjectParams> = {
   id: invalidObjectDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (context.target !== 'difficulty')
         throw new Error('Invalid Object requires a difficulty beatmap.');
      const difficulty = context.beatmap.data.difficulty;
      const lightshow = context.beatmap.data.lightshow;
      const { requirements, orderedDifficulty } = context.beatmap;
      const noMappingExtensions =
         requirements !== null && !requirements.includes('Mapping Extensions');
      const noodleExtensions = requirements?.includes('Noodle Extensions');
      const results: ICheckResult[] = [];
      function appendInvalid<T extends wrapper.IWrapBaseObject>(
         code: InvalidObjectCode,
         values: readonly T[],
         valid: (value: T, signal: AbortSignal) => boolean,
      ): boolean {
         const [source, label] = invalidObjects[code];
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

      for (const [code, values, ordered] of [
         ['note-saber', difficulty.colorNotes, orderedDifficulty.colorNotes],
         ['arc-saber', difficulty.arcs, orderedDifficulty.arcs],
         ['chain-saber', difficulty.chains, orderedDifficulty.chains],
      ] as const) {
         if (
            values.length !== ordered.length &&
            !appendInvalid<wrapper.IWrapBaseObject & { color: number }>(
               code,
               values,
               ({ color }) => isRedNoteColor(color) || isBlueNoteColor(color),
            )
         )
            return [];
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
               'note',
               difficulty.colorNotes,
               noodleExtensions ? (note) => !hasMappingExtensionsNote(note) : isValidGridNote,
            ) ||
            !appendInvalid('obstacle', difficulty.obstacles, validObstacle) ||
            !appendInvalid(
               'bomb',
               difficulty.bombNotes,
               noodleExtensions ? (bomb) => !hasMappingExtensionsBombNote(bomb) : isValidGridNote,
            ) ||
            !appendInvalid(
               'arc',
               difficulty.arcs,
               noodleExtensions ? (arc) => !hasMappingExtensionsArc(arc) : isValidArc,
            ) ||
            !appendInvalid(
               'chain',
               difficulty.chains,
               noodleExtensions ? (chain) => !hasMappingExtensionsChain(chain) : isValidChain,
            ) ||
            (!noodleExtensions &&
               !appendInvalid('rotation-event', difficulty.rotationEvents, isValidRotationEvent))
         )
            return [];
      }
      if (
         !appendInvalid('waypoint', lightshow.waypoints, isValidWaypoint) ||
         !appendInvalid('event', lightshow.basicEvents, isValidBasicEvent) ||
         !appendInvalid('light-color-event', lightshow.lightColorEventBoxGroups, validColorGroup) ||
         !appendInvalid(
            'light-rotation-event',
            lightshow.lightRotationEventBoxGroups,
            validRotationGroup,
         ) ||
         !appendInvalid(
            'light-translation-event',
            lightshow.lightTranslationEventBoxGroups,
            validTranslationGroup,
         ) ||
         !appendInvalid('fx-event', lightshow.fxEventBoxGroups, validFxGroup)
      )
         return [];
      results.sort((a, b) => outputOrder[a.code] - outputOrder[b.code]);
      return results;
   },
};
