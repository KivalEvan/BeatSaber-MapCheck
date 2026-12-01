import { tempoControl } from '../../types/checks/controls';
import { defineCheckWithToggle } from '../../types/checks/order';

export const slowSliderDefinition = defineCheckWithToggle({
   id: 'slowSlider',
   category: 'note',
   title: 'Slow Slider',
   description: 'Find sliders that require a slow swing.',
   defaults: { enabled: true, minSpeed: 0.025 },
   controls: [tempoControl('minSpeed', 'min speed (ms): ', ' (prec): ')],
});

export type ISlowSliderParams = typeof slowSliderDefinition.defaults;
