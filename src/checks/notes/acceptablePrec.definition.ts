import { toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';

export interface IAcceptablePrecParams extends IJsonObject {
   readonly enabled: boolean;
   prec: number[];
}

export const acceptablePrecDefinition = defineCheck<IAcceptablePrecParams>({
   id: 'acceptablePrec',
   version: 1,
   category: 'note',
   title: 'Acceptable Beat Precision',
   description: 'Validate note timing placement is within timing precision.\ni.e: 1/8 1/6 1/x',
   defaults: { enabled: true, prec: [8, 6] },
   controls: [
      toggleControl('enabled', 'Acceptable Beat Precision: ', {
         description:
            'Validate note timing placement is within timing precision.\ni.e: 1/8 1/6 1/x',
      }),
      { type: 'text', key: 'prec', label: '', parse: 'positive-integers' },
   ],
});
