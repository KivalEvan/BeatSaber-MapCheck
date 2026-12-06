import { NoteJumpSpeed, round, EaseType } from 'bsmap';
import type {
   ICheckExecutor,
   ICheckResult,
   ILocationRef,
   IDifficultyCheckContext,
} from '../../types/checks/contracts';
import {
   njsDefinition,
   type INjsParams,
   type IVnjsParams,
   vnjsDefinition,
} from './checks.definition.ts';
import { textCheckResult } from '../textCheckResult';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { njsTarget } from '../../beatmap/njs';
import type { IBeatmapContainer } from '../../beatmap/container';

function staticNjsResult(
   code: string,
   severity: 'error' | 'warning',
   label: string,
   value: string,
): ICheckResult {
   return textCheckResult(njsDefinition.id, code, severity, [label, value]);
}

export const njsExecutor: ICheckExecutor<INjsParams> = {
   id: njsDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      if (context.target !== 'difficulty')
         throw new Error('NJS Check requires a difficulty beatmap.');
      const { njs, timeProcessor } = context.beatmap;
      const results: ICheckResult[] = [];
      if (context.beatmap.info.njs === 0)
         results.push(staticNjsResult('unset', 'error', 'Unset NJS', 'fallback NJS is used'));
      if (njs.value > 23)
         results.push(
            staticNjsResult(
               'too-high',
               'warning',
               `NJS is too high (${round(njs.value, 2)})`,
               'use lower whenever possible',
            ),
         );
      if (njs.value < 3)
         results.push(
            staticNjsResult(
               'too-low',
               'warning',
               `NJS is too low (${round(njs.value, 2)})`,
               'timing is less significant below this',
            ),
         );
      if (njs.jd > 36)
         results.push(
            staticNjsResult(
               'jump-distance-high',
               'warning',
               'Very high jump distance',
               `${round(njs.jd, 2)}`,
            ),
         );
      if (njs.jd < 18)
         results.push(
            staticNjsResult(
               'jump-distance-low',
               'warning',
               'Very low jump distance',
               `${round(njs.jd, 2)}`,
            ),
         );
      if (njs.jd > njs.calcJdOptimal()[1]) {
         results.push(
            staticNjsResult(
               'jump-distance-uncomfortable',
               'warning',
               `High jump distance warning (>${round(njs.calcJdOptimal()[1], 2)})`,
               'NJS & offset may be uncomfortable to play',
            ),
         );
      }
      if (timeProcessor.toRealTime(njs.hjd, false) < 0.42) {
         results.push(
            staticNjsResult(
               'reaction-time',
               'warning',
               `Very quick reaction time (${round(timeProcessor.toRealTime(njs.hjd, false) * 1000)}ms)`,
               'may lead to suboptimal gameplay',
            ),
         );
      }
      if (njs.calcHjd(0) + njs.offset < NoteJumpSpeed.HJD_MIN) {
         results.push(
            staticNjsResult(
               'negative-offset',
               'warning',
               'Unnecessary negative offset',
               `will not drop below ${NoteJumpSpeed.HJD_MIN}`,
            ),
         );
      }
      return signal.aborted ? [] : results;
   },
};

const VALID_EASINGS = new Set<number>(Object.values(EaseType));
const UNSUPPORTED_EASINGS = new Set<number>([
   EaseType.IN_SINE,
   EaseType.OUT_SINE,
   EaseType.IN_CUBIC,
   EaseType.OUT_CUBIC,
   EaseType.IN_QUART,
   EaseType.OUT_QUART,
   EaseType.IN_QUINT,
   EaseType.OUT_QUINT,
   EaseType.IN_EXPO,
   EaseType.OUT_EXPO,
]);
const BOUNDED_EASINGS = new Set<number>([
   EaseType.NONE,
   EaseType.LINEAR,
   EaseType.IN_QUAD,
   EaseType.OUT_QUAD,
   EaseType.INOUT_QUAD,
   EaseType.INOUT_SINE,
   EaseType.INOUT_CUBIC,
   EaseType.INOUT_QUART,
   EaseType.INOUT_QUINT,
   EaseType.INOUT_EXPO,
   EaseType.IN_CIRC,
   EaseType.OUT_CIRC,
   EaseType.INOUT_CIRC,
   EaseType.IN_BOUNCE,
   EaseType.OUT_BOUNCE,
   EaseType.INOUT_BOUNCE,
]);

function variableNjsResult(
   code: string,
   label: string,
   locations: ILocationRef[],
   severity: ICheckResult['severity'] = 'warning',
): ICheckResult {
   return textCheckResult(vnjsDefinition.id, code, severity, label, { locations });
}

function rankingResults(
   context: IDifficultyCheckContext,
   params: IVnjsParams,
   signal: AbortSignal,
   events: IBeatmapContainer['orderedDifficulty']['njsEvents'],
   sourceIndex: (index: number) => number,
): ICheckResult[] {
   const { njs, orderedDifficulty, playableRange, timeProcessor } = context.beatmap;
   const changed: ILocationRef[] = [];
   const belowFloor: ILocationRef[] = [];
   const unsupported: ILocationRef[] = [];
   let currentNjs = njs.value;
   let groupStartNjs = currentNjs;
   let previousTime = timeProcessor.toRealTime(0);
   const firstInteractive = playableRange?.first ?? Infinity;
   const lastInteractive = orderedDifficulty.chains.reduce(
      (last, chain) => Math.max(last, precalculated(chain)[PrecalculateKey.TAIL_SECOND_TIME]),
      playableRange?.last ?? -Infinity,
   );
   let minimumNjs = Infinity;
   let maximumNjs = -Infinity;
   let bounded = true;
   for (let i = 0; i < events.length; i++) {
      if (signal.aborted) return [];
      const event = events[i];
      const location = { source: 'njsEvent', index: sourceIndex(i), beat: event.time } as const;
      const targetNjs = njsTarget(njs.value, currentNjs, event);
      if (targetNjs < params.minNjs) belowFloor.push(location);
      if (!VALID_EASINGS.has(event.easing) || UNSUPPORTED_EASINGS.has(event.easing)) {
         unsupported.push(location);
      }
      currentNjs = targetNjs;
      if (events[i + 1]?.time === event.time) continue;
      const time = precalculated(event)[PrecalculateKey.SECOND_TIME];
      if (time > previousTime && time >= firstInteractive && previousTime <= lastInteractive) {
         // This envelope can prove a failure; it does not prove base NJS is used in gameplay.
         if (targetNjs !== groupStartNjs && !BOUNDED_EASINGS.has(event.easing)) bounded = false;
         minimumNjs = Math.min(minimumNjs, groupStartNjs, targetNjs);
         maximumNjs = Math.max(maximumNjs, groupStartNjs, targetNjs);
      }
      if (event.time > 0 && targetNjs !== groupStartNjs) {
         changed.push(location);
      }
      groupStartNjs = currentNjs;
      previousTime = time;
   }
   if (previousTime <= lastInteractive) {
      minimumNjs = Math.min(minimumNjs, currentNjs);
      maximumNjs = Math.max(maximumNjs, currentNjs);
   }
   const results: ICheckResult[] = [];
   if (params.requireConstant && changed.length) {
      results.push(variableNjsResult('nonconstant', 'NJS must remain constant', changed, 'rank'));
   }
   if (params.checkMinimum && njs.value < params.minNjs) {
      results.push(
         variableNjsResult('base-below-floor', `Base NJS is below ${params.minNjs}`, [], 'rank'),
      );
   }
   if (params.checkMinimum && belowFloor.length) {
      results.push(
         variableNjsResult(
            'below-floor',
            `NJS below ${params.minNjs} at an event`,
            belowFloor,
            'rank',
         ),
      );
   }
   if (params.checkEasing && unsupported.length) {
      results.push(
         variableNjsResult(
            'unsupported-easing',
            'Unsupported NJS event easing',
            unsupported,
            'rank',
         ),
      );
   }
   if (
      params.checkBaseRange &&
      bounded &&
      firstInteractive !== Infinity &&
      (maximumNjs < njs.value || minimumNjs > njs.value)
   ) {
      results.push(
         variableNjsResult(
            'base-outside-range',
            'Base NJS is outside the range used between the first and last interactable objects',
            [],
            'rank',
         ),
      );
   }
   return results;
}

export const vnjsExecutor: ICheckExecutor<IVnjsParams> = {
   id: vnjsDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (context.target !== 'difficulty')
         throw new Error('Variable NJS requires a difficulty beatmap.');
      const { njs, data, orderedDifficulty } = context.beatmap;
      const njsEvents = orderedDifficulty.njsEvents;
      const raw = data.difficulty.njsEvents;
      const indices = raw === njsEvents ? null : new Map(raw.map((event, index) => [event, index]));
      const sourceIndex = (index: number) => indices?.get(njsEvents[index]) ?? index;
      const slow: ILocationRef[] = [];
      const high: ILocationRef[] = [];
      const quick: ILocationRef[] = [];
      let currentNjs = njs.value;
      let previousNjs = currentNjs;
      let previousTime = context.beatmap.timeProcessor.toRealTime(0);
      for (let index = 0; index < njsEvents.length; index++) {
         if (signal.aborted) return [];
         const event = njsEvents[index];
         const location = {
            source: 'njsEvent',
            index: sourceIndex(index),
            beat: event.time,
         } as const;
         currentNjs = njsTarget(njs.value, currentNjs, event);
         if (!event.previous && currentNjs < 4) slow.push(location);
         if (!event.previous && currentNjs > 24) high.push(location);
         if (njsEvents[index + 1]?.time === event.time) continue;
         const time = precalculated(event)[PrecalculateKey.SECOND_TIME];
         const timeDiff = time - previousTime;
         if (event.time > 0 && timeDiff > 0 && Math.abs(currentNjs - previousNjs) > 2 * timeDiff)
            quick.push(location);
         previousTime = time;
         previousNjs = currentNjs;
      }
      const results: ICheckResult[] = [];
      if (slow.length) results.push(variableNjsResult('very-slow', 'Very slow vNJS', slow));
      if (high.length) results.push(variableNjsResult('very-high', 'Very high vNJS', high));
      if (quick.length) results.push(variableNjsResult('quick-change', 'Quick vNJS change', quick));
      if (
         params.requireConstant ||
         params.checkMinimum ||
         params.checkEasing ||
         params.checkBaseRange
      ) {
         results.push(...rankingResults(context, params, signal, njsEvents, sourceIndex));
      }
      if (signal.aborted) return [];
      return results;
   },
};
