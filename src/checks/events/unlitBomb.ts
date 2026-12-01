import {
   EnvironmentName,
   isFadeEventValue,
   isFlashEventValue,
   isOffEventValue,
   isOnEventValue,
   isV2Environment,
   type wrapper,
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

interface ILightTimeline {
   state: LightState;
   localPointer: number;
   readonly transitions: [time: number, lit: boolean][];
}

type LightColor = wrapper.IWrapBasicEvent['customData']['color' | '_color'];

function isDimColor(color: LightColor): boolean {
   if (!color) return false;
   return (
      (typeof color[3] === 'number' && color[3] < 0.25) ||
      Math.max(color[0], color[1], color[2]) < 0.25
   );
}

function orderedLightEvents<T extends { type: number }>(
   events: readonly T[],
   timelines: ReadonlyMap<number, ILightTimeline>,
): T[] {
   if (events.length <= timelines.size)
      return events.filter((event) => timelines.has(event.type)).sort((a, b) => a.type - b.type);

   // The track table lists numeric keys in ascending order. Bucket events without reordering ties.
   const tracks = new Map<number, T[]>();
   for (const type of timelines.keys()) tracks.set(type, []);
   events.forEach((event) => tracks.get(event.type)?.push(event));
   const ordered: T[] = [];
   return ordered.concat(...tracks.values());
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

      const tracks = BasicTrackDefinitions[environment] ?? BasicTrackDefinitions.DefaultEnvironment;
      const timelines = new Map<number, ILightTimeline>();
      for (const key of Object.keys(tracks)) {
         const type = Number(key);
         if (isLightEvent(type, environment))
            timelines.set(type, {
               state: LightState.OFF,
               transitions: [[0, false]],
               localPointer: -1,
            });
      }
      const eventsLight = orderedLightEvents(events, timelines);
      const fadeTime = 1;
      const reactTime = 0.25;
      for (const event of eventsLight) {
         if (signal.aborted) return [];
         const timeline = timelines.get(event.type)!;
         const { transitions } = timeline;
         const time = precalculated(event)[PrecalculateKey.SECOND_TIME];

         if (
            (isOnEventValue(event.value) || isFlashEventValue(event.value)) &&
            timeline.state !== LightState.ON
         ) {
            const last = transitions.at(-1)!;
            if (last[0] >= time) {
               last[0] = time;
               last[1] = true;
            } else transitions.push([time, true]);
            timeline.state = LightState.ON;
         }
         if (isFadeEventValue(event.value)) {
            const last = transitions.at(-1)!;
            if (last[0] >= time) last[1] = true;
            else transitions.push([time, true]);
            transitions.push([time + fadeTime, false]);
            timeline.state = LightState.FADE;
         }
         if (
            ((event.floatValue ?? 1) < 0.25 ||
               isOffEventValue(event.value) ||
               isDimColor(event.customData._color) ||
               isDimColor(event.customData.color)) &&
            timeline.state !== LightState.OFF
         ) {
            let darkAt = time + reactTime;
            if (timeline.state === LightState.FADE) {
               darkAt = Math.min(darkAt, transitions.at(-1)![0]);
               // Another fade can leave a redundant lit transition after this new end.
               while (transitions.length > 1 && transitions.at(-1)![0] >= darkAt) transitions.pop();
            }
            transitions.push([darkAt, false]);
            timeline.state = LightState.OFF;
         }
      }

      // A single dark transition can never light a bomb.
      for (const [type, { transitions }] of timelines) {
         if (transitions.length === 1 && !transitions[0][1]) timelines.delete(type);
      }
      const locations: ILocationRef[] = [];
      for (let index = 0; index < bombs.length; index++) {
         if (signal.aborted) return [];

         const bomb = bombs[index];
         const time = precalculated(bomb)[PrecalculateKey.SECOND_TIME] - reactTime;
         let isLit = false;
         for (const light of timelines.values()) {
            while (light.localPointer + 1 < light.transitions.length) {
               if (time < light.transitions[light.localPointer + 1][0]) break;
               light.localPointer++;
            }
            // Keep the current state when no transition occurs before the next bomb.
            if (light.localPointer >= 0 && light.transitions[light.localPointer][1]) {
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
