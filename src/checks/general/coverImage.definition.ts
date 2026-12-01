import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface ICoverImageParams extends IJsonObject {
   readonly enabled: boolean;
}

export const coverImageDefinition: ICheckDefinition<ICoverImageParams> = {
   id: 'coverImage',
   version: 1,
   category: 'general',
   title: 'Validate Cover Image',
   description: 'Validate cover image.',
   order: {
      input: CheckInputOrder.GENERAL_COVER_IMAGE,
      output: CheckOutputOrder.GENERAL_COVER_IMAGE,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Validate Cover Image',
         description: 'Validate cover image.',
      },
   ],
};
