import { defineToggleCheck } from '../../types/checks/order';

export const hitboxStairDefinition = defineToggleCheck({
   id: 'hitboxStair',
   category: 'note',
   title: 'Hitbox Staircase',
   description: 'Check for overlapping post-swing hitbox with note hitbox during swing.',
});
