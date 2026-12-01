import { defineToggleCheck } from '../../types/checks/order';

export const improperWindowDefinition = defineToggleCheck({
   id: 'improperWindow',
   category: 'note',
   title: 'Improper Window Snap',
   description: 'Check for slanted window snap timing.',
});
