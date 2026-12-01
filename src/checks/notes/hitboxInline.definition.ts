import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IHitboxInlineParams extends IJsonObject {
   readonly enabled: boolean;
}

export const hitboxInlineDefinition: ICheckDefinition<IHitboxInlineParams> = {
   id: 'hitboxInline',
   version: 1,
   category: 'note',
   title: 'Hitbox Inline',
   description: 'Check for overlapping note hitbox for inline note.',
   order: {
      input: CheckInputOrder.NOTES_HITBOX_INLINE,
      output: CheckOutputOrder.NOTES_HITBOX_INLINE,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Hitbox Inline',
         description: 'Check for overlapping note hitbox for inline note.',
      },
   ],
};
