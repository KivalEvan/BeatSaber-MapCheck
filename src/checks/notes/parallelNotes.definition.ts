import { defineToggleCheck } from '../../types/checks/order';

export const parallelNotesDefinition = defineToggleCheck({
   id: 'parallelNotes',
   category: 'note',
   title: 'Parallel Notes',
   description: 'Also known as Lollope, notes that are parallel to each other.',
});
