import { tempoControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheckWithToggle } from '../../types/checks/order';

export interface ISlowSliderParams extends IJsonObject {
   readonly enabled: boolean;
   minSpeed: number;
}

export const slowSliderDefinition = defineCheckWithToggle<ISlowSliderParams>({
   id: 'slowSlider',
   version: 1,
   category: 'note',
   title: 'Slow Slider',
   description: 'Find sliders that require a slow swing.',
   defaults: { enabled: true, minSpeed: 0.025 },
   controls: [tempoControl('minSpeed', 'min speed (ms): ', ' (prec): ')],
});
