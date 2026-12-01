import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IVarySwingParams = IToggleCheckParams;

export const varySwingDefinition = defineToggleCheck({
   id: 'varySwing',
   version: 1,
   category: 'note',
   title: 'Varying Swing Speed',
   description: 'Check for varying swing speed due to changes in slider distance.',
   defaults: { enabled: true },
});
