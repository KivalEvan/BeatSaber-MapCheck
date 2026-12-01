import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IStackedNoteParams extends IJsonObject {
   readonly enabled: boolean;
}

export const stackedNoteDefinition: ICheckDefinition<IStackedNoteParams> = {
   id: 'stackedNote',
   version: 1,
   category: 'note',
   title: 'Stacked Note',
   description: 'Look for stacked note.',
   order: {
      input: CheckInputOrder.NOTES_STACKED_NOTE,
      output: CheckOutputOrder.NOTES_STACKED_NOTE,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Stacked Note',
         description: 'Look for stacked note.',
      },
   ],
};
