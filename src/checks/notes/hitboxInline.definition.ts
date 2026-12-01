import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IHitboxInlineParams = IToggleCheckParams;

export const hitboxInlineDefinition = defineToggleCheck({
   id: 'hitboxInline',
   version: 1,
   category: 'note',
   title: 'Hitbox Inline',
   description: 'Check for overlapping note hitbox for inline note.',
   defaults: { enabled: true },
});
