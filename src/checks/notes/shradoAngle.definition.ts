import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IShradoAngleParams extends IJsonObject {
   readonly enabled: boolean;
   distance: number;
   maxTime: number;
}

export const shradoAngleDefinition: ICheckDefinition<IShradoAngleParams> = {
   id: 'shradoAngle',
   version: 1,
   category: 'note',
   title: 'shrado Angle',
   description: 'Look for common negative curvature pattern.',
   order: {
      input: CheckInputOrder.NOTES_SHRADO_ANGLE,
      output: CheckOutputOrder.NOTES_SHRADO_ANGLE,
   },
   defaults: { enabled: false, distance: 1, maxTime: 0.15 },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'shrado Angle',
         description: 'Look for common negative curvature pattern.',
      },
      {
         type: 'number',
         key: 'distance',
         label: 'min distance: ',
         min: 0,
         integer: true,
         breakBefore: true,
         clampMin: true,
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
