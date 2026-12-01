import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IHitboxPathParams extends IJsonObject {
   readonly enabled: boolean;
}

export const hitboxPathDefinition: ICheckDefinition<IHitboxPathParams> = {
   id: 'hitboxPath',
   version: 1,
   category: 'note',
   title: 'Hitbox Path',
   description: 'Check for overlapping pre-swing note hitbox at same time.',
   order: { input: CheckInputOrder.NOTES_HITBOX_PATH, output: CheckOutputOrder.NOTES_HITBOX_PATH },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Hitbox Path',
         description: 'Check for overlapping pre-swing note hitbox at same time.',
      },
   ],
};
