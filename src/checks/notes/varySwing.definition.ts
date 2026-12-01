import { defineToggleCheck } from '../../types/checks/order';

export const varySwingDefinition = defineToggleCheck({
   id: 'varySwing',
   category: 'note',
   title: 'Varying Swing Speed',
   description: 'Check for varying swing speed due to changes in slider distance.',
});
