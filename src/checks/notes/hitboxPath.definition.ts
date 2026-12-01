import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IHitboxPathParams = IToggleCheckParams;

export const hitboxPathDefinition = defineToggleCheck({
   id: 'hitboxPath',
   version: 1,
   category: 'note',
   title: 'Hitbox Path',
   description: 'Check for overlapping pre-swing note hitbox at same time.',
   defaults: { enabled: true },
});
