import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IVisionBlockParams extends IJsonObject {
   readonly enabled: boolean;
   specific: 'difficulty' | 'time';
   minTime: number;
   maxTime: number;
}

export const visionBlockDefinition: ICheckDefinition<IVisionBlockParams> = {
   id: 'visionBlock',
   version: 1,
   category: 'note',
   title: 'Vision Block',
   description: 'Check for vision block caused by center note.',
   order: {
      input: CheckInputOrder.NOTES_VISION_BLOCK,
      output: CheckOutputOrder.NOTES_VISION_BLOCK,
   },
   defaults: { enabled: true, specific: 'difficulty', minTime: 0.1, maxTime: 0.5 },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Vision Block',
         description: 'Check for vision block caused by center note.',
      },
      {
         type: 'radio',
         key: 'specific',
         group: 'vb-spec',
         breakBefore: true,
         label: '',
         options: [
            { label: ' VB time specific ', value: 'time' },
            { label: ' VB difficulty specific ', value: 'difficulty' },
         ],
      },
      {
         type: 'tempo',
         key: 'minTime',
         label: 'min time (ms): ',
         beatLabel: ' (beat): ',
         storedUnit: 'seconds',
         min: 0,
         beatMin: 0,
         beatStep: 0.1,
         maximumKey: 'maxTime',
      },
      {
         type: 'tempo',
         key: 'maxTime',
         label: 'max time (ms): ',
         beatLabel: ' (beat): ',
         storedUnit: 'seconds',
         min: 0,
         beatMin: 0,
         beatStep: 0.1,
      },
   ],
};
