import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IParallelNotesParams = IToggleCheckParams;

export const parallelNotesDefinition = defineToggleCheck({
   id: 'parallelNotes',
   version: 1,
   category: 'note',
   title: 'Parallel Notes',
   description: 'Also known as Lollope, notes that are parallel to each other.',
   defaults: { enabled: true },
});
