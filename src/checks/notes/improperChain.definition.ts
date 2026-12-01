import { toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';

export interface IImproperChainParams extends IJsonObject {
   readonly enabled: boolean;
   Unrankable: boolean;
}

export const improperChainDefinition = defineCheck<IImproperChainParams>({
   id: 'improperChain',
   version: 1,
   category: 'note',
   title: 'Improper Chain',
   description: 'Check for correct use of chain.',
   defaults: { enabled: true, Unrankable: false },
   controls: [
      {
         type: 'group',
         label: '',
         controls: [
            toggleControl('enabled', 'Improper Chain', {
               description: 'Check for correct use of chain.',
            }),
            {
               type: 'group',
               label: '',
               container: 'list',
               controls: [
                  toggleControl('Unrankable', 'Unrankable', {
                     description: 'Check for Unrankable angle offset.',
                  }),
               ],
            },
         ],
      },
   ],
});
