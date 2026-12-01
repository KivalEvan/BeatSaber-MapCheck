import { defineToggleCheck } from '../../types/checks/order';

export const hitboxInlineDefinition = defineToggleCheck({
   id: 'hitboxInline',
   category: 'note',
   title: 'Hitbox Inline',
   description: 'Check for overlapping note hitbox for inline note.',
});
