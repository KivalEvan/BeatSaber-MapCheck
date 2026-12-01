import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IVarySwingParams = IToggleCheckParams;

export const varySwingDefinition = defineToggleCheck({
   id: 'varySwing',
   category: 'note',
   title: 'Varying Swing Speed',
   description: 'Check for varying swing speed due to changes in slider distance.',
});
