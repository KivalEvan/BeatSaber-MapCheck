import {
   EnvironmentName,
   EventKind,
   isOffEventValue,
   isV2Environment,
   wrapper,
   round,
} from 'bsmap';
import { BasicTrackDefinitions } from 'bsmap/environment';
import { textCheckResult } from '../textCheckResult.ts';
import type {
   IDifficultyCheckContext,
   ICheckExecutor,
   ICheckResult,
} from '../../types/checks/contracts';
import type { IInsufficientLightParams } from './checks.definition.ts';
import { isLightEvent } from '../../beatmap/objects';

function sufficientLight(
   events: wrapper.IWrapBasicEvent[],
   environment: EnvironmentName,
   minEvents: number,
): boolean {
   let count = 0;
   for (let index = events.length - 1; index >= 0; index--) {
      if (isLightEvent(events[index].type, environment) && !isOffEventValue(events[index].value)) {
         count++;
         if (count >= minEvents) return true;
      }
   }
   return count >= minEvents;
}

function checkLightDensity(
   { beatmap, audioDuration }: IDifficultyCheckContext,
   minEventsPerBeat: number,
   signal: AbortSignal,
): ICheckResult[] {
   const { environment, originalEnvironment, timeProcessor } = beatmap;
   const lightshow = beatmap.data.lightshow;
   const tracks =
      originalEnvironment === environment ? BasicTrackDefinitions[environment] : undefined;
   if (!audioDuration || !tracks || lightshow.lightColorEventBoxGroups.length) {
      const reason = !audioDuration
         ? 'Load the audio to measure the song length in beats.'
         : 'GLS light distribution or an unsupported environment requires manual review.';
      return [
         textCheckResult(insufficientLightExecutor.id, 'density-manual', 'warning', [
            'Check light-event density manually',
            reason,
         ]),
      ];
   }
   const startBeat = timeProcessor.toBeatTime(0);
   const endBeat = timeProcessor.toBeatTime(audioDuration);
   const beats = endBeat - startBeat;
   let count = 0;
   // Density includes off events, but only on known light tracks within the song.
   for (const event of lightshow.basicEvents) {
      if (signal.aborted) return [];
      if (
         tracks[event.type]?.type === EventKind.Light &&
         event.time >= startBeat &&
         event.time <= endBeat
      )
         count++;
   }
   if (count < beats * minEventsPerBeat) {
      return [
         textCheckResult(insufficientLightExecutor.id, 'low-density', 'rank', [
            `Light-event density below ${minEventsPerBeat} events per beat`,
            `${count} basic light events across ${round(beats, 2)} beats.`,
         ]),
      ];
   }
   return [];
}

function checkEventCount({ beatmap }: IDifficultyCheckContext, minEvents: number): ICheckResult[] {
   const { environment, originalEnvironment } = beatmap;
   if (originalEnvironment !== environment)
      return [
         {
            id: 'insufficientLight.unknown',
            checkId: insufficientLightExecutor.id,
            code: 'unknown-light',
            severity: 'warning',
            message: [
               { type: 'text', text: 'Check lighting manually for the selected environment' },
            ],
         },
      ];
   if (sufficientLight(beatmap.data.lightshow.basicEvents, environment, minEvents)) return [];
   if (isV2Environment(environment) || environment === 'GlassDesertEnvironment') {
      return [
         {
            id: 'insufficientLight.insufficient',
            checkId: insufficientLightExecutor.id,
            code: 'insufficient-light',
            severity: 'rank',
            message: [{ type: 'text', text: 'Insufficient light event' }],
         },
      ];
   }
   return [
      {
         id: 'insufficientLight.unknown',
         checkId: insufficientLightExecutor.id,
         code: 'unknown-light',
         severity: 'rank',
         message: [
            { type: 'text', text: 'Unknown light event' },
            { type: 'text', text: 'v3 environment light should be manually checked' },
         ],
      },
   ];
}

export const insufficientLightExecutor: ICheckExecutor<IInsufficientLightParams> = {
   id: 'insufficientLight',
   run(context, params, signal): ICheckResult[] {
      if (context.target !== 'difficulty') {
         throw new Error('Insufficient Lighting Event requires a difficulty beatmap.');
      }
      if (signal.aborted) return [];

      return params.rule === 'beatleader'
         ? checkLightDensity(context, params.minEventsPerBeat, signal)
         : checkEventCount(context, params.minEvents);
   },
};
