import {
   EnvironmentName,
   isFadeEventValue,
   isFlashEventValue,
   isOffEventValue,
   isOnEventValue,
   isV2Environment,
} from 'bsmap';
import { BasicTrackDefinitions } from 'bsmap/environment';
import { ICheckExecutor, ICheckResult, ILocationRef } from '../../types/checks/contracts';
import { type IUnlitBombParams, unlitBombDefinition } from './unlitBomb.definition';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { isLightEvent } from '../../beatmap/objects';

const enum LightState {
   OFF = 0,
   FADE = 1,
   ON = 2,
}

export const unlitBombExecutor: ICheckExecutor<IUnlitBombParams> = {
   id: unlitBombDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (context.target !== 'difficulty') {
         throw new Error('Unlit Bomb requires a difficulty beatmap.');
      }

      const bombs = context.beatmap.data.difficulty.bombNotes;
      const events = context.beatmap.data.lightshow.basicEvents;
      const environment: EnvironmentName = context.beatmap.environment;
      if (isV2Environment(environment) || !events.length || signal.aborted) return [];

      const commonEvent = Object.keys(
         BasicTrackDefinitions[environment] ?? BasicTrackDefinitions['DefaultEnvironment'],
      ).map(Number);
      const eventsLight = events
         .filter(
            (event) => isLightEvent(event.type, environment) && commonEvent.includes(event.type),
         )
         .sort((a, b) => a.type - b.type);
      const eventState: Record<number, { state: LightState; time: number; fadeTime: number }> =
         Object.fromEntries(
            commonEvent.map((event) => [event, { state: LightState.OFF, time: 0, fadeTime: 0 }]),
         );
      const eventLitTime: Record<
         number,
         { last: [number, boolean]; states: [number, boolean][]; localPointer: number }
      > = {};
      commonEvent.forEach((event) => {
         const state = [0, false] as [number, boolean];
         eventLitTime[event] = { last: state, states: [state], localPointer: -1 };
      });
      const fadeTime = 1;
      const reactTime = 0.25;
      for (const event of eventsLight) {
         if (signal.aborted) return [];

         if (
            (isOnEventValue(event.value) || isFlashEventValue(event.value)) &&
            eventState[event.type].state !== LightState.ON
         ) {
            eventState[event.type] = {
               state: LightState.ON,
               time: precalculated(event)[PrecalculateKey.SECOND_TIME],
               fadeTime: 0,
            };
            if (
               eventLitTime[event.type].last[0] >= precalculated(event)[PrecalculateKey.SECOND_TIME]
            ) {
               const lightTime = eventLitTime[event.type].last;
               lightTime[0] = precalculated(event)[PrecalculateKey.SECOND_TIME];
               lightTime[1] = true;
            } else {
               eventLitTime[event.type].last = [
                  precalculated(event)[PrecalculateKey.SECOND_TIME],
                  true,
               ];
               eventLitTime[event.type].states.push(eventLitTime[event.type].last);
            }
         }
         if (isFadeEventValue(event.value)) {
            eventState[event.type] = {
               state: LightState.OFF,
               time: precalculated(event)[PrecalculateKey.SECOND_TIME],
               fadeTime,
            };
            if (
               eventLitTime[event.type].last[0] >= precalculated(event)[PrecalculateKey.SECOND_TIME]
            ) {
               const lightTime = eventLitTime[event.type].last;
               lightTime[1] = true;
            } else {
               eventLitTime[event.type].last = [
                  precalculated(event)[PrecalculateKey.SECOND_TIME],
                  true,
               ];
               eventLitTime[event.type].states.push(eventLitTime[event.type].last);
            }
            eventLitTime[event.type].last = [
               precalculated(event)[PrecalculateKey.SECOND_TIME] + fadeTime,
               false,
            ];
            eventLitTime[event.type].states.push(eventLitTime[event.type].last);
         }
         if (
            ((event.floatValue ?? 1) < 0.25 ||
               isOffEventValue(event.value) ||
               (event.customData._color &&
                  ((typeof event.customData._color[3] === 'number' &&
                     event.customData._color[3] < 0.25) ||
                     Math.max(
                        event.customData._color[0],
                        event.customData._color[1],
                        event.customData._color[2],
                     ) < 0.25)) ||
               (event.customData.color &&
                  ((typeof event.customData.color[3] === 'number' &&
                     event.customData.color[3] < 0.25) ||
                     Math.max(
                        event.customData.color[0],
                        event.customData.color[1],
                        event.customData.color[2],
                     ) < 0.25))) &&
            eventState[event.type].state !== LightState.OFF
         ) {
            eventState[event.type] = {
               state: LightState.OFF,
               time: precalculated(event)[PrecalculateKey.SECOND_TIME],
               fadeTime:
                  eventState[event.type].state === LightState.ON
                     ? reactTime
                     : Math.min(reactTime, eventState[event.type].fadeTime),
            };
            eventLitTime[event.type].last = [
               precalculated(event)[PrecalculateKey.SECOND_TIME] +
                  (eventState[event.type].state === LightState.ON
                     ? reactTime
                     : Math.min(reactTime, eventState[event.type].fadeTime)),
               false,
            ];
            eventLitTime[event.type].states.push(eventLitTime[event.type].last);
         }
      }

      const locations: ILocationRef[] = [];
      for (let index = 0; index < bombs.length; index++) {
         if (signal.aborted) return [];

         const bomb = bombs[index];
         let isLit = false;
         for (const event in eventLitTime) {
            const light = eventLitTime[event];
            while (light.localPointer + 1 < light.states.length) {
               if (
                  precalculated(bomb)[PrecalculateKey.SECOND_TIME] - reactTime <
                  light.states[light.localPointer + 1][0]
               ) {
                  break;
               }
               light.localPointer++;
            }
            // Keep the current state when no transition occurs before the next bomb.
            if (light.localPointer >= 0 && light.states[light.localPointer][1]) {
               isLit = true;
               break;
            }
         }
         if (!isLit) locations.push({ source: 'bombNote', index, beat: bomb.time });
      }

      if (!locations.length) return [];
      return [
         {
            id: 'unlitBomb.unlit',
            checkId: unlitBombDefinition.id,
            code: 'unlit-bomb',
            severity: 'warning',
            message: [{ type: 'text', text: 'Unlit bomb' }],
            locations,
         },
      ];
   },
};
