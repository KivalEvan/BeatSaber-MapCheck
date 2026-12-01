import { tempoControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheckWithToggle } from '../../types/checks/order';

export interface IInlineAngleParams extends IJsonObject {
   readonly enabled: boolean;
   maxTime: number;
}

export const inlineAngleDefinition = defineCheckWithToggle<IInlineAngleParams>({
   id: 'inlineAngle',
   version: 1,
   category: 'note',
   title: 'Inline Sharp Angle',
   description: 'Check for angle changes within inline note.',
   defaults: { enabled: true, maxTime: 0.15 },
   controls: [tempoControl('maxTime', 'max time (ms): ', ' (beat): ', { beatStep: 0.1 })],
});
