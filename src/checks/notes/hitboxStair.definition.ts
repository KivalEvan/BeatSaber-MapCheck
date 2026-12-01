import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IHitboxStairParams = IToggleCheckParams;

export const hitboxStairDefinition = defineToggleCheck({
   id: 'hitboxStair',
   version: 1,
   category: 'note',
   title: 'Hitbox Staircase',
   description: 'Check for overlapping post-swing hitbox with note hitbox during swing.',
   defaults: { enabled: true },
});
