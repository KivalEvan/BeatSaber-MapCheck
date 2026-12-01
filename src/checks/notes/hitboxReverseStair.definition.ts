import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IHitboxReverseStairParams = IToggleCheckParams;

export const hitboxReverseStairDefinition = defineToggleCheck({
   id: 'hitboxReverseStair',
   category: 'note',
   title: 'Hitbox Reverse Staircase',
   description: 'Check for overlapping pre-swing hitbox with note hitbox during swing.',
});
