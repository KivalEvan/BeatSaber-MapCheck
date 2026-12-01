import { toggleControl } from '../../types/checks/controls';
import { defineCheck } from '../../types/checks/order';

export const acceptablePrecDefinition = defineCheck({
   id: 'acceptablePrec',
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

export type IAcceptablePrecParams = typeof acceptablePrecDefinition.defaults;
