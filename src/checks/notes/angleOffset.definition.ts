import { toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';

export interface IAngleOffsetParams extends IJsonObject {
   readonly enabled: boolean;
   Unrankable: boolean;
   Negative: boolean;
   Excess: boolean;
   readonly 'Ignore Snap': boolean;
}

export const angleOffsetDefinition = defineCheck<IAngleOffsetParams>({
   id: 'angleOffset',
   version: 1,
   category: 'note',
   title: 'Angle Offset',
   description: 'Check for unusual angle offset including for rankable criteria.',
   defaults: {
      enabled: false,
      Unrankable: false,
      Negative: false,
      Excess: false,
      'Ignore Snap': false,
   },
   controls: [
      {
         type: 'group',
         label: '',
         controls: [
            toggleControl('enabled', 'Angle Offset', {
               description: 'Check for unusual angle offset including for rankable criteria.',
            }),
            {
               type: 'group',
               label: '',
               container: 'list',
               controls: [
                  toggleControl('Unrankable', 'Unrankable', {
                     description: 'Check for Unrankable angle offset.',
                  }),
                  toggleControl('Negative', 'Negative', {
                     description: 'Check for Negative angle offset.',
                  }),
                  toggleControl('Excess', 'Excess', {
                     description: 'Check for Excess angle offset.',
                  }),
                  toggleControl('Ignore Snap', 'Ignore Snap', {
                     description: 'Check for Ignore Snap angle offset.',
                  }),
               ],
            },
         ],
      },
   ],
});
