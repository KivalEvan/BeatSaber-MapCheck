import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IImproperChainParams extends IJsonObject {
   readonly enabled: boolean;
   Unrankable: boolean;
}

export const improperChainDefinition: ICheckDefinition<IImproperChainParams> = {
   id: 'improperChain',
   version: 1,
   category: 'note',
   title: 'Improper Chain',
   description: 'Check for correct use of chain.',
   order: {
      input: CheckInputOrder.NOTES_IMPROPER_CHAIN,
      output: CheckOutputOrder.NOTES_IMPROPER_CHAIN,
   },
   defaults: { enabled: true, Unrankable: false },
   controls: [
      {
         type: 'group',
         label: '',
         controls: [
            {
               type: 'toggle',
               key: 'enabled',
               label: 'Improper Chain',
               description: 'Check for correct use of chain.',
            },
            {
               type: 'group',
               label: '',
               container: 'list',
               controls: [
                  {
                     type: 'toggle',
                     key: 'Unrankable',
                     label: 'Unrankable',
                     description: 'Check for Unrankable angle offset.',
                  },
               ],
            },
         ],
      },
   ],
};
