import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IHammerHitParams = IToggleCheckParams;

export const hammerHitDefinition = defineToggleCheck({
   id: 'hammerHit',
   version: 1,
   category: 'note',
   title: 'Hammer Hit',
   description:
      'Bomb placement that is too close to another note path causing risk of hitting the bomb.',
   defaults: { enabled: true },
});
