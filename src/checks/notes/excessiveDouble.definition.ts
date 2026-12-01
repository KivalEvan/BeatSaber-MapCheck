import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheckWithToggle } from '../../types/checks/order';

export interface IExcessiveDoubleParams extends IJsonObject {
   readonly enabled: boolean;
   readonly threshold: number;
}

export const excessiveDoubleDefinition = defineCheckWithToggle<IExcessiveDoubleParams>({
   id: 'excessiveDouble',
   version: 1,
   category: 'note',
   title: 'Excessive Double',
   description: 'Check for impractical amount of double notes.',
   defaults: { enabled: true, threshold: 0.6 },
   controls: [],
});
