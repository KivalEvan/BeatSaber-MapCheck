import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IParallelNotesParams extends IJsonObject {
   readonly enabled: boolean;
}

export const parallelNotesDefinition: ICheckDefinition<IParallelNotesParams> = {
   id: 'parallelNotes',
   version: 1,
   category: 'note',
   title: 'Parallel Notes',
   description: 'Also known as Lollope, notes that are parallel to each other.',
   order: {
      input: CheckInputOrder.NOTES_PARALLEL_NOTES,
      output: CheckOutputOrder.NOTES_PARALLEL_NOTES,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Parallel Notes',
         description: 'Also known as Lollope, notes that are parallel to each other.',
      },
   ],
};
