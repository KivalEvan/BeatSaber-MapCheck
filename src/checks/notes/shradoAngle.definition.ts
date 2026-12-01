import { numberControl, tempoControl } from '../../types/checks/controls';
import { defineCheckWithToggle } from '../../types/checks/order';

export const shradoAngleDefinition = defineCheckWithToggle({
   id: 'shradoAngle',
   category: 'note',
   title: 'shrado Angle',
   description: 'Look for common negative curvature pattern.',
   defaults: { enabled: false, distance: 1, maxTime: 0.15 },
   controls: [
      numberControl('distance', 'min distance: ', {
         min: 0,
         integer: true,
         breakBefore: true,
         clampMin: true,
      }),
      tempoControl('maxTime', 'max time (ms): ', ' (beat): ', { beatStep: 0.1 }),
   ],
});

export type IShradoAngleParams = typeof shradoAngleDefinition.defaults;
