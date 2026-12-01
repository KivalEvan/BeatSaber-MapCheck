import { defineToggleCheck } from '../../types/checks/order';

export const hammerHitDefinition = defineToggleCheck({
   id: 'hammerHit',
   category: 'note',
   title: 'Hammer Hit',
   description:
      'Bomb placement that is too close to another note path causing risk of hitting the bomb.',
});
