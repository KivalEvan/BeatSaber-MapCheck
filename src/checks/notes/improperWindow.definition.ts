import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IImproperWindowParams = IToggleCheckParams;

export const improperWindowDefinition = defineToggleCheck({
   id: 'improperWindow',
   version: 1,
   category: 'note',
   title: 'Improper Window Snap',
   description: 'Check for slanted window snap timing.',
   defaults: { enabled: true },
});
