import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IInlineAngleParams extends IJsonObject {
   readonly enabled: boolean;
   maxTime: number;
}

export const inlineAngleDefinition: ICheckDefinition<IInlineAngleParams> = {
   id: 'inlineAngle',
   version: 1,
   category: 'note',
   title: 'Inline Sharp Angle',
   description: 'Check for angle changes within inline note.',
   order: {
      input: CheckInputOrder.NOTES_INLINE_ANGLE,
      output: CheckOutputOrder.NOTES_INLINE_ANGLE,
   },
   defaults: { enabled: true, maxTime: 0.15 },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Inline Sharp Angle',
         description: 'Check for angle changes within inline note.',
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
