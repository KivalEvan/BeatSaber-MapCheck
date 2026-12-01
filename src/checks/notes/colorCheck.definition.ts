import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IColorCheckParams extends IJsonObject {
   readonly enabled: boolean;
}

export const colorCheckDefinition: ICheckDefinition<IColorCheckParams> = {
   id: 'colorCheck',
   version: 1,
   category: 'note',
   title: 'Color Check',
   description: 'Compare note color with other colored note and the arrow on itself.',
   order: { input: CheckInputOrder.NOTES_COLOR_CHECK, output: CheckOutputOrder.NOTES_COLOR_CHECK },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Color Check (EXPERIMENTAL)',
         description: 'Compare note color with other colored note and the arrow on itself.',
      },
   ],
};
