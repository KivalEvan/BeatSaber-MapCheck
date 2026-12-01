import {
   EnvironmentName,
   EventKind,
   isOffEventValue,
   isV2Environment,
   wrapper,
   round,
} from 'bsmap';
import { BasicTrackDefinitions } from 'bsmap/environment';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import {
   insufficientLightDefinition,
   type IInsufficientLightParams,
} from './insufficientLight.definition';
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

export const insufficientLightExecutor: ICheckExecutor<IInsufficientLightParams> = {
   id: insufficientLightDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (context.target !== 'difficulty') {
         throw new Error('Insufficient Lighting Event requires a difficulty beatmap.');
      }
      if (signal.aborted) return [];

      const { environment, originalEnvironment } = context.beatmap;
      if (params.rule === 'beatleader') {
         const duration = context.audioDuration;
         const lightshow = context.beatmap.data.lightshow;
         const tracks =
            originalEnvironment === environment ? BasicTrackDefinitions[environment] : undefined;
         if (!duration || !tracks || lightshow.lightColorEventBoxGroups.length) {
            return [
               {
                  id: 'insufficientLight.density-manual',
                  checkId: insufficientLightDefinition.id,
                  code: 'density-manual',
                  severity: 'warning',
                  message: [
                     { type: 'text', text: 'Check light-event density manually' },
                     {
                        type: 'text',
                        text: !duration
                           ? 'Load the audio to measure the song length in beats.'
                           : 'GLS light distribution or an unsupported environment requires manual review.',
                     },
                  ],
               },
            ];
         }
         const time = context.beatmap.timeProcessor;
         const startBeat = time.toBeatTime(0);
         const endBeat = time.toBeatTime(duration);
         const beats = endBeat - startBeat;
         let count = 0;
         for (const event of lightshow.basicEvents) {
            if (signal.aborted) return [];
            if (
               tracks[event.type]?.type === EventKind.Light &&
               event.time >= startBeat &&
               event.time <= endBeat
            )
               count++;
         }
         return count < beats * params.minEventsPerBeat
            ? [
                 {
                    id: 'insufficientLight.low-density',
                    checkId: insufficientLightDefinition.id,
                    code: 'low-density',
                    severity: 'rank',
                    message: [
                       {
                          type: 'text',
                          text: `Light-event density below ${params.minEventsPerBeat} events per beat`,
                       },
                       {
                          type: 'text',
                          text: `${count} basic light events across ${round(beats, 2)} beats.`,
                       },
                    ],
                 },
              ]
            : [];
      }
      if (originalEnvironment !== environment)
         return [
            {
               id: 'insufficientLight.unknown',
               checkId: insufficientLightDefinition.id,
               code: 'unknown-light',
               severity: 'warning',
               message: [
                  { type: 'text', text: 'Check lighting manually for the selected environment' },
               ],
            },
         ];
      if (
         sufficientLight(context.beatmap.data.lightshow.basicEvents, environment, params.minEvents)
      )
         return [];
      if (isV2Environment(environment) || environment === 'GlassDesertEnvironment') {
         return [
            {
               id: 'insufficientLight.insufficient',
               checkId: insufficientLightDefinition.id,
               code: 'insufficient-light',
               severity: 'rank',
               message: [{ type: 'text', text: 'Insufficient light event' }],
            },
         ];
      }
      return [
         {
            id: 'insufficientLight.unknown',
            checkId: insufficientLightDefinition.id,
            code: 'unknown-light',
            severity: 'rank',
            message: [
               { type: 'text', text: 'Unknown light event' },
               { type: 'text', text: 'v3 environment light should be manually checked' },
            ],
         },
      ];
   },
};
