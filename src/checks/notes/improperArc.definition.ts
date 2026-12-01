import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IImproperArcParams extends IJsonObject {
   readonly enabled: boolean;
   Unrankable: boolean;
   readonly Disconnected: boolean;
   readonly Intersected: boolean;
}

export const improperArcDefinition: ICheckDefinition<IImproperArcParams> = {
   id: 'improperArc',
   version: 1,
   category: 'note',
   title: 'Improper Arc',
   description: 'Check for correct use of arc.',
   order: {
      input: CheckInputOrder.NOTES_IMPROPER_ARC,
      output: CheckOutputOrder.NOTES_IMPROPER_ARC,
   },
   defaults: { enabled: true, Unrankable: false, Disconnected: true, Intersected: true },
   controls: [
      {
         type: 'group',
         label: '',
         controls: [
            {
               type: 'toggle',
               key: 'enabled',
               label: 'Improper Arc',
               description: 'Check for correct use of arc.',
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
                  {
                     type: 'toggle',
                     key: 'Disconnected',
                     label: 'Disconnected',
                     description: 'Check for Disconnected angle offset.',
                  },
                  {
                     type: 'toggle',
                     key: 'Intersected',
                     label: 'Intersected',
                     description: 'Check for Intersected angle offset.',
                  },
               ],
            },
         ],
      },
   ],
};
