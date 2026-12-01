import { tempoControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheckWithToggle } from '../../types/checks/order';

export interface IVisionBlockParams extends IJsonObject {
   readonly enabled: boolean;
   specific: 'difficulty' | 'time';
   minTime: number;
   maxTime: number;
}

export const visionBlockDefinition = defineCheckWithToggle<IVisionBlockParams>({
   id: 'visionBlock',
   version: 1,
   category: 'note',
   title: 'Vision Block',
   description: 'Check for vision block caused by center note.',
   defaults: { enabled: true, specific: 'difficulty', minTime: 0.1, maxTime: 0.5 },
   controls: [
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
      tempoControl('minTime', 'min time (ms): ', ' (beat): ', {
         beatStep: 0.1,
         maximumKey: 'maxTime',
      }),
      tempoControl('maxTime', 'max time (ms): ', ' (beat): ', { beatStep: 0.1 }),
   ],
});
