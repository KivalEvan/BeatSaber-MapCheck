import { toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';
import { controlGroup, controlList } from '../groupedControls';

export interface IImproperChainParams extends IJsonObject {
   readonly enabled: boolean;
   Unrankable: boolean;
}

export const improperChainDefinition = defineCheck<IImproperChainParams>({
   id: 'improperChain',
   category: 'note',
   title: 'Improper Chain',
   description: 'Check for correct use of chain.',
   defaults: { enabled: true, Unrankable: false },
   controls: [
      controlGroup(
         toggleControl('enabled', 'Improper Chain', {
            description: 'Check for correct use of chain.',
         }),
         controlList(
            toggleControl('Unrankable', 'Unrankable', {
               description: 'Check for Unrankable angle offset.',
            }),
         ),
      ),
   ],
});
