import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IHitboxReverseStairParams = IToggleCheckParams;

export const hitboxReverseStairDefinition = defineToggleCheck({
   id: 'hitboxReverseStair',
   version: 1,
   category: 'note',
   title: 'Hitbox Reverse Staircase',
   description: 'Check for overlapping pre-swing hitbox with note hitbox during swing.',
   defaults: { enabled: true },
});
