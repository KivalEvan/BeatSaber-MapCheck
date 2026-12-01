import { defineCheckWithToggle } from '../../types/checks/order';

export const excessiveDoubleDefinition = defineCheckWithToggle({
   id: 'excessiveDouble',
   category: 'note',
   title: 'Excessive Double',
   description: 'Check for impractical amount of double notes.',
   defaults: { enabled: true, threshold: 0.6 } as const,
   controls: [],
});

export type IExcessiveDoubleParams = typeof excessiveDoubleDefinition.defaults;
