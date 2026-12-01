import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IHitboxStairParams extends IJsonObject {
   readonly enabled: boolean;
}

export const hitboxStairDefinition: ICheckDefinition<IHitboxStairParams> = {
   id: 'hitboxStair',
   version: 1,
   category: 'note',
   title: 'Hitbox Staircase',
   description: 'Check for overlapping post-swing hitbox with note hitbox during swing.',
   order: {
      input: CheckInputOrder.NOTES_HITBOX_STAIR,
      output: CheckOutputOrder.NOTES_HITBOX_STAIR,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Hitbox Staircase',
         description: 'Check for overlapping post-swing hitbox with note hitbox during swing.',
      },
   ],
};
