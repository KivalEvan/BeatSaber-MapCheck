import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IDoubleDirectionalParams extends IJsonObject {
   readonly enabled: boolean;
}

export const doubleDirectionalDefinition: ICheckDefinition<IDoubleDirectionalParams> = {
   id: 'doubleDirectional',
   version: 1,
   category: 'note',
   title: 'Double-directional',
   description: 'Check double-directional note swing (this may not mean parity break).',
   order: {
      input: CheckInputOrder.NOTES_DOUBLE_DIRECTIONAL,
      output: CheckOutputOrder.NOTES_DOUBLE_DIRECTIONAL,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Double-directional',
         description: 'Check double-directional note swing (this may not mean parity break).',
      },
   ],
};
