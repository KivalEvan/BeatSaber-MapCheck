import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IAcceptablePrecParams extends IJsonObject {
   readonly enabled: boolean;
   prec: number[];
}

export const acceptablePrecDefinition: ICheckDefinition<IAcceptablePrecParams> = {
   id: 'acceptablePrec',
   version: 1,
   category: 'note',
   title: 'Acceptable Beat Precision',
   description: 'Validate note timing placement is within timing precision.\ni.e: 1/8 1/6 1/x',
   order: {
      input: CheckInputOrder.NOTES_ACCEPTABLE_PRECISION,
      output: CheckOutputOrder.NOTES_ACCEPTABLE_PRECISION,
   },
   defaults: { enabled: true, prec: [8, 6] },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Acceptable Beat Precision: ',
         description:
            'Validate note timing placement is within timing precision.\ni.e: 1/8 1/6 1/x',
      },
      { type: 'text', key: 'prec', label: '', parse: 'positive-integers' },
   ],
};
