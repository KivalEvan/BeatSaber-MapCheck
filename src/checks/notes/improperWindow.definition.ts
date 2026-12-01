import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IImproperWindowParams extends IJsonObject {
   readonly enabled: boolean;
}

export const improperWindowDefinition: ICheckDefinition<IImproperWindowParams> = {
   id: 'improperWindow',
   version: 1,
   category: 'note',
   title: 'Improper Window Snap',
   description: 'Check for slanted window snap timing.',
   order: {
      input: CheckInputOrder.NOTES_IMPROPER_WINDOW,
      output: CheckOutputOrder.NOTES_IMPROPER_WINDOW,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Improper Window Snap',
         description: 'Check for slanted window snap timing.',
      },
   ],
};
