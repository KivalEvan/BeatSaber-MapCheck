import { tempoControl } from '../../types/checks/controls';
import { defineCheckWithToggle } from '../../types/checks/order';

export const inlineAngleDefinition = defineCheckWithToggle({
   id: 'inlineAngle',
   category: 'note',
   title: 'Inline Sharp Angle',
   description: 'Check for angle changes within inline note.',
   defaults: { enabled: true, maxTime: 0.15 },
   controls: [tempoControl('maxTime', 'max time (ms): ', ' (beat): ', { beatStep: 0.1 })],
});

export type IInlineAngleParams = typeof inlineAngleDefinition.defaults;
