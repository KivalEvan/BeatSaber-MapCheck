import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IUnlitBombParams = IToggleCheckParams;

export const unlitBombDefinition = defineToggleCheck({
   id: 'unlitBomb',
   version: 1,
   category: 'event',
   title: 'Unlit Bomb',
   description: 'Check for lighting around bomb.',
   defaults: { enabled: true },
});
