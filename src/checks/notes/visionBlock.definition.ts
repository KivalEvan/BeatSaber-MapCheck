import { tempoControl, toggleControl } from '../../types/checks/controls';
import { defineCheck } from '../../types/checks/order';

export const visionBlockDefinition = defineCheck({
   id: 'visionBlock',
   category: 'note',
   title: 'Vision Block',
   description:
      'Find possible vision blocks caused by center notes. BeatLeader visibility also needs rating-based and in-game review.',
   defaults: {
      enabled: true,
      specific: 'difficulty' as 'difficulty' | 'time' | 'beatleader',
      minTime: 0.1,
      maxTime: 0.5,
   },
   controls: [
      toggleControl('enabled', 'Vision Block', {
         description: 'Check for vision block caused by center note.',
      }),
      {
         type: 'select',
         key: 'specific',
         label: 'Mode',
         options: [
            { label: 'VB time specific', value: 'time' },
            { label: 'VB difficulty specific', value: 'difficulty' },
            { label: 'BeatLeader review', value: 'beatleader' },
         ],
      },
      tempoControl('minTime', 'min time (ms): ', ' (beat): ', {
         beatStep: 0.1,
         maximumKey: 'maxTime',
      }),
      tempoControl('maxTime', 'max time (ms): ', ' (beat): ', { beatStep: 0.1 }),
   ],
});

export type IVisionBlockParams = typeof visionBlockDefinition.defaults;
