import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IHitboxReverseStairParams extends IJsonObject {
   readonly enabled: boolean;
}

export const hitboxReverseStairDefinition: ICheckDefinition<IHitboxReverseStairParams> = {
   id: 'hitboxReverseStair',
   version: 1,
   category: 'note',
   title: 'Hitbox Reverse Staircase',
   description: 'Check for overlapping pre-swing hitbox with note hitbox during swing.',
   order: {
      input: CheckInputOrder.NOTES_HITBOX_REVERSE_STAIR,
      output: CheckOutputOrder.NOTES_HITBOX_REVERSE_STAIR,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Hitbox Reverse Staircase',
         description: 'Check for overlapping pre-swing hitbox with note hitbox during swing.',
      },
   ],
};
