import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface ISlowSliderParams extends IJsonObject {
   readonly enabled: boolean;
   minSpeed: number;
}

export const slowSliderDefinition: ICheckDefinition<ISlowSliderParams> = {
   id: 'slowSlider',
   version: 1,
   category: 'note',
   title: 'Slow Slider',
   description: 'Find sliders that require a slow swing.',
   order: { input: CheckInputOrder.NOTES_SLOW_SLIDER, output: CheckOutputOrder.NOTES_SLOW_SLIDER },
   defaults: { enabled: true, minSpeed: 0.025 },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Slow Slider',
         description: 'Find sliders that require a slow swing.',
      },
      {
         type: 'tempo',
         key: 'minSpeed',
         label: 'min speed (ms): ',
         beatLabel: ' (prec): ',
         storedUnit: 'seconds',
         min: 0,
         beatMin: 0,
      },
   ],
};
