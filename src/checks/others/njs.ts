import { NoteJumpSpeed, round } from 'bsmap';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { njsDefinition, type INjsParams } from './njs.definition';

function result(
   code: string,
   severity: 'error' | 'warning',
   label: string,
   value: string,
): ICheckResult {
   return {
      id: `njs.${code}`,
      checkId: njsDefinition.id,
      code,
      severity,
      message: [
         { type: 'text', text: label },
         { type: 'text', text: value },
      ],
   };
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
         results.push(result('unset', 'error', 'Unset NJS', 'fallback NJS is used'));
      if (njs.value > 23)
         results.push(
            result(
               'too-high',
               'warning',
               `NJS is too high (${round(njs.value, 2)})`,
               'use lower whenever possible',
            ),
         );
      if (njs.value < 3)
         results.push(
            result(
               'too-low',
               'warning',
               `NJS is too low (${round(njs.value, 2)})`,
               'timing is less significant below this',
            ),
         );
      if (njs.jd > 36)
         results.push(
            result(
               'jump-distance-high',
               'warning',
               'Very high jump distance',
               `${round(njs.jd, 2)}`,
            ),
         );
      if (njs.jd < 18)
         results.push(
            result('jump-distance-low', 'warning', 'Very low jump distance', `${round(njs.jd, 2)}`),
         );
      if (njs.jd > njs.calcJdOptimal()[1]) {
         results.push(
            result(
               'jump-distance-uncomfortable',
               'warning',
               `High jump distance warning (>${round(njs.calcJdOptimal()[1], 2)})`,
               'NJS & offset may be uncomfortable to play',
            ),
         );
      }
      if (timeProcessor.toRealTime(njs.hjd, false) < 0.42) {
         results.push(
            result(
               'reaction-time',
               'warning',
               `Very quick reaction time (${round(timeProcessor.toRealTime(njs.hjd, false) * 1000)}ms)`,
               'may lead to suboptimal gameplay',
            ),
         );
      }
      if (njs.calcHjd(0) + njs.offset < NoteJumpSpeed.HJD_MIN) {
         results.push(
            result(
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
