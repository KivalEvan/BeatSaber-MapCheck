import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IExcessiveDoubleParams extends IJsonObject {
   readonly enabled: boolean;
   readonly threshold: number;
}

export const excessiveDoubleDefinition: ICheckDefinition<IExcessiveDoubleParams> = {
   id: 'excessiveDouble',
   version: 1,
   category: 'note',
   title: 'Excessive Double',
   description: 'Check for impractical amount of double notes.',
   order: {
      input: CheckInputOrder.NOTES_EXCESSIVE_DOUBLE,
      output: CheckOutputOrder.NOTES_EXCESSIVE_DOUBLE,
   },
   defaults: { enabled: true, threshold: 0.6 },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Excessive Double',
         description: 'Check for impractical amount of double notes.',
      },
   ],
};
