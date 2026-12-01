import { EnvironmentName, isOffEventValue, isV2Environment, wrapper } from 'bsmap';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import {
   insufficientLightDefinition,
   type IInsufficientLightParams,
} from './insufficientLight.definition';
import { isLightEvent } from '../../beatmap/objects';

function sufficientLight(events: wrapper.IWrapBasicEvent[], environment: EnvironmentName): boolean {
   let count = 0;
   for (let index = events.length - 1; index >= 0; index--) {
      if (isLightEvent(events[index].type, environment) && !isOffEventValue(events[index].value)) {
         count++;
         if (count > 10) return true;
      }
   }
   return false;
}

export const insufficientLightExecutor: ICheckExecutor<IInsufficientLightParams> = {
   id: insufficientLightDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (context.target !== 'difficulty') {
         throw new Error('Insufficient Lighting Event requires a difficulty beatmap.');
      }
      if (signal.aborted) return [];

      const environment = context.beatmap.environment;
      if (sufficientLight(context.beatmap.data.lightshow.basicEvents, environment)) return [];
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
