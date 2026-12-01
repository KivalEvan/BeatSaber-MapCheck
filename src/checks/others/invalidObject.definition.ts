import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IInvalidObjectParams extends IJsonObject {
   readonly enabled: boolean;
}

export const invalidObjectDefinition: ICheckDefinition<IInvalidObjectParams> = {
   id: 'invalidObject',
   version: 1,
   category: 'other',
   title: 'Invalid Object',
   description: 'Validate beatmap object to be compatible with vanilla (ignores for modded).',
   order: {
      input: CheckInputOrder.OTHERS_INVALID_OBJECT,
      output: CheckOutputOrder.OTHERS_INVALID_OBJECT,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Invalid Object',
         description: 'Validate beatmap object to be compatible with vanilla (ignores for modded).',
      },
   ],
};
