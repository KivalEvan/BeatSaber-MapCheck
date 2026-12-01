import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IHammerHitParams extends IJsonObject {
   readonly enabled: boolean;
}

export const hammerHitDefinition: ICheckDefinition<IHammerHitParams> = {
   id: 'hammerHit',
   version: 1,
   category: 'note',
   title: 'Hammer Hit',
   description:
      'Bomb placement that is too close to another note path causing risk of hitting the bomb.',
   order: { input: CheckInputOrder.NOTES_HAMMER_HIT, output: CheckOutputOrder.NOTES_HAMMER_HIT },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Hammer Hit',
         description:
            'Bomb placement that is too close to another note path causing risk of hitting the bomb.',
      },
   ],
};
