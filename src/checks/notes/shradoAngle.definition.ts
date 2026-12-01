import { numberControl, tempoControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheckWithToggle } from '../../types/checks/order';

export interface IShradoAngleParams extends IJsonObject {
   readonly enabled: boolean;
   distance: number;
   maxTime: number;
}

export const shradoAngleDefinition = defineCheckWithToggle<IShradoAngleParams>({
   id: 'shradoAngle',
   version: 1,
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
