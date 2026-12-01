import { defineToggleCheck } from '../../types/checks/order';

export const hitboxPathDefinition = defineToggleCheck({
   id: 'hitboxPath',
   category: 'note',
   title: 'Hitbox Path',
   description: 'Check for overlapping pre-swing note hitbox at same time.',
});
