import {
   EventKind,
   isFadeEventValue,
   isFlashEventValue,
   isOffEventValue,
   isOnEventValue,
   round,
   type wrapper,
} from 'bsmap';
import { BasicTrackDefinitions } from 'bsmap/environment';
import type {
   IDifficultyCheckContext,
   ICheckExecutor,
   ICheckResult,
   ILocationRef,
} from '../../types/checks/contracts';
import type { IUnlitBombParams } from './checks.definition.ts';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { isLightEvent } from '../../beatmap/objects';

const enum LightState {
   OFF = 0,
   FADE = 1,
   ON = 2,
}

interface ILightTimeline {
   state: LightState;
   readonly transitions: [time: number, lit: boolean][];
}

const enum BombLightState {
   DARK,
   LIT,
   UNKNOWN,
}

interface ILightInterval {
   readonly start: number;
   end: number;
}

function overlaps(intervals: readonly ILightInterval[], start: number, end: number): boolean {
   let low = 0;
   let high = intervals.length;
   while (low < high) {
      const middle = (low + high) >>> 1;
      if (intervals[middle].end <= start) low = middle + 1;
      else high = middle;
   }
   return low < intervals.length && intervals[low].start <= end;
}

function manualBombLighting(): ICheckResult {
   return {
      id: 'unlitBomb.manual',
      checkId: unlitBombExecutor.id,
      code: 'manual-lighting',
      severity: 'warning',
      message: [
         { type: 'text', text: 'Check bomb lighting manually' },
         {
            type: 'text',
            text: "Confirm visible lighting throughout each bomb's presence; GLS, fades and custom lighting are not simulated.",
         },
      ],
   };
}

function basicLightState(event: wrapper.IWrapBasicEvent, minBrightness: number): BombLightState {
   // Only whole-track, constant basic values establish a brightness interval.
   if (Object.keys(event.customData).length) return BombLightState.UNKNOWN;
   if (isOffEventValue(event.value)) return BombLightState.DARK;
   if (!isOnEventValue(event.value)) return BombLightState.UNKNOWN;
   return event.floatValue >= minBrightness ? BombLightState.LIT : BombLightState.DARK;
}

function continuousBombLighting(
   context: IDifficultyCheckContext,
   params: IUnlitBombParams,
   signal: AbortSignal,
): ICheckResult[] {
   const { bombNotes } = context.beatmap.data.difficulty;
   if (!bombNotes.length || signal.aborted) return [];
   const lightshow = context.beatmap.data.lightshow;
   const { environment, originalEnvironment } = context.beatmap;
   const tracks =
      originalEnvironment === environment ? BasicTrackDefinitions[environment] : undefined;
   if (!tracks || lightshow.lightColorEventBoxGroups.length) return [manualBombLighting()];

   const states = new Map<number, BombLightState>();
   const dark: ILightInterval[] = [];
   const unknown: ILightInterval[] = [];
   let litCount = 0;
   let unknownCount = 0;
   let previousTime = Number.NEGATIVE_INFINITY;
   const addInterval = (end: number): void => {
      if (litCount || end === previousTime) return;
      const intervals = unknownCount ? unknown : dark;
      const last = intervals.at(-1);
      if (last?.end === previousTime) last.end = end;
      else intervals.push({ start: previousTime, end });
   };
   const events = lightshow.basicEvents
      .filter((event) => tracks[event.type]?.type === EventKind.Light)
      .sort((a, b) => a.time - b.time);
   for (const event of events) {
      if (signal.aborted) return [];
      const seconds = precalculated(event)[PrecalculateKey.SECOND_TIME];
      addInterval(seconds);
      const previous = states.get(event.type) ?? BombLightState.DARK;
      if (previous === BombLightState.LIT) litCount--;
      if (previous === BombLightState.UNKNOWN) unknownCount--;
      const next = basicLightState(event, params.minBrightness);
      states.set(event.type, next);
      if (next === BombLightState.LIT) litCount++;
      if (next === BombLightState.UNKNOWN) unknownCount++;
      previousTime = seconds;
   }
   addInterval(Number.POSITIVE_INFINITY);

   const locations: ILocationRef[] = [];
   let requiresReview = false;
   for (let index = 0; index < bombNotes.length; index++) {
      if (signal.aborted) return [];
      const bomb = bombNotes[index];
      const hitTime = precalculated(bomb)[PrecalculateKey.SECOND_TIME];
      if (overlaps(dark, hitTime - params.reactionTime, hitTime)) {
         locations.push({ source: 'bombNote', index, beat: bomb.time });
      } else if (overlaps(unknown, hitTime - params.reactionTime, hitTime)) requiresReview = true;
   }
   const results: ICheckResult[] = [];
   if (locations.length) {
      const brightness = round(params.minBrightness * 100, 3);
      const milliseconds = round(params.reactionTime * 1000, 3);
      results.push({
         id: 'unlitBomb.unlit',
         checkId: unlitBombExecutor.id,
         code: 'unlit-bomb',
         severity: 'rank',
         message: [
            { type: 'text', text: `Bomb lighting below ${brightness}% before hit` },
            {
               type: 'text',
               text: `A basic light must stay at or above ${brightness}% throughout the ${milliseconds}ms before the bomb. Check visibility until it has passed in-game.`,
            },
         ],
         locations,
      });
   }
   if (requiresReview) results.push(manualBombLighting());
   return results;
}

const FADE_SECONDS = 1;
const REACTION_SECONDS = 0.25;
const DIM_THRESHOLD = 0.25;

type LightColor = wrapper.IWrapBasicEvent['customData']['color' | '_color'];

function isDimColor(color: LightColor): boolean {
   if (!color) return false;
   return (
      (typeof color[3] === 'number' && color[3] < DIM_THRESHOLD) ||
      Math.max(color[0], color[1], color[2]) < DIM_THRESHOLD
   );
}

function orderedLightEvents<T extends { type: number; time: number }>(
   events: readonly T[],
   timelines: ReadonlyMap<number, ILightTimeline>,
): readonly T[] {
   // Light tracks are independent, so chronological input can run in its original order.
   let previousBeat = Number.NEGATIVE_INFINITY;
   let ordered = true;
   for (const event of events) {
      const beat = event.time;
      if (!Number.isFinite(beat) || beat < previousBeat) {
         ordered = false;
         break;
      }
      previousBeat = beat;
   }
   if (ordered) return events;

   if (events.length > timelines.size) {
      // The track table lists numeric keys in ascending order. Sort the beats within each track.
      const tracks = new Map<number, T[]>();
      for (const type of timelines.keys()) tracks.set(type, []);
      let finiteBeats = true;
      events.forEach((event) => {
         const track = tracks.get(event.type);
         if (!track) return;
         track.push(event);
         finiteBeats &&= Number.isFinite(event.time);
      });
      if (finiteBeats) {
         const ordered: T[] = [];
         return ordered.concat(
            ...Array.from(tracks.values(), (track) => track.sort((a, b) => a.time - b.time)),
         );
      }
   }
   // A nonfinite beat can make the sort order depend on comparisons across tracks.
   return events
      .filter((event) => timelines.has(event.type))
      .sort((a, b) => a.type - b.type || a.time - b.time);
}

function updateTimeline(
   timeline: ILightTimeline,
   event: wrapper.IWrapBasicEvent,
   time: number,
): void {
   const { transitions } = timeline;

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
      transitions.push([time + FADE_SECONDS, false]);
      timeline.state = LightState.FADE;
   }
   if (
      ((event.floatValue ?? 1) < DIM_THRESHOLD ||
         isOffEventValue(event.value) ||
         isDimColor(event.customData._color) ||
         isDimColor(event.customData.color)) &&
      timeline.state !== LightState.OFF
   ) {
      let darkAt = time + REACTION_SECONDS;
      if (timeline.state === LightState.FADE) {
         darkAt = Math.min(darkAt, transitions.at(-1)![0]);
         // Another fade can leave a redundant lit transition after this new end.
         while (transitions.length > 1 && transitions.at(-1)![0] >= darkAt) transitions.pop();
      }
      transitions.push([darkAt, false]);
      timeline.state = LightState.OFF;
   }
}

function isLitAt(timelines: ReadonlyMap<number, ILightTimeline>, time: number): boolean {
   for (const { transitions } of timelines.values()) {
      // The last transition at or before the requested time sets the current state.
      let low = 0;
      let high = transitions.length;
      while (low < high) {
         const middle = (low + high) >>> 1;
         if (transitions[middle][0] <= time) low = middle + 1;
         else high = middle;
      }
      if (low > 0 && transitions[low - 1][1]) return true;
   }
   return false;
}

function approximateBombLighting(
   { beatmap }: IDifficultyCheckContext,
   signal: AbortSignal,
): ICheckResult[] {
   const bombs = beatmap.data.difficulty.bombNotes;
   const events = beatmap.data.lightshow.basicEvents;
   const { environment } = beatmap;
   if (!bombs.length || signal.aborted) return [];
   if (
      beatmap.originalEnvironment !== environment ||
      beatmap.data.lightshow.lightColorEventBoxGroups.length
   )
      return [manualBombLighting()];

   const tracks = BasicTrackDefinitions[environment] ?? BasicTrackDefinitions.DefaultEnvironment;
   const timelines = new Map<number, ILightTimeline>();
   for (const key of Object.keys(tracks)) {
      const type = Number(key);
      if (isLightEvent(type, environment))
         timelines.set(type, { state: LightState.OFF, transitions: [[0, false]] });
   }
   for (const event of orderedLightEvents(events, timelines)) {
      const timeline = timelines.get(event.type);
      if (!timeline) continue;
      if (signal.aborted) return [];
      updateTimeline(timeline, event, precalculated(event)[PrecalculateKey.SECOND_TIME]);
   }

   // A single dark transition can never light a bomb.
   for (const [type, { transitions }] of timelines) {
      if (transitions.length === 1 && !transitions[0][1]) timelines.delete(type);
   }
   const locations: ILocationRef[] = [];
   for (let index = 0; index < bombs.length; index++) {
      if (signal.aborted) return [];

      const bomb = bombs[index];
      const time = precalculated(bomb)[PrecalculateKey.SECOND_TIME] - REACTION_SECONDS;
      if (!isLitAt(timelines, time)) locations.push({ source: 'bombNote', index, beat: bomb.time });
   }

   if (!locations.length) return [];
   return [
      {
         id: 'unlitBomb.unlit',
         checkId: unlitBombExecutor.id,
         code: 'unlit-bomb',
         severity: 'warning',
         message: [{ type: 'text', text: 'Unlit bomb' }],
         locations,
      },
   ];
}

export const unlitBombExecutor: ICheckExecutor<IUnlitBombParams> = {
   id: 'unlitBomb',
   run(context, params, signal): ICheckResult[] {
      if (context.target !== 'difficulty') {
         throw new Error('Unlit Bomb requires a difficulty beatmap.');
      }

      return params.rule === 'beatleader'
         ? continuousBombLighting(context, params, signal)
         : approximateBombLighting(context, signal);
   },
};
