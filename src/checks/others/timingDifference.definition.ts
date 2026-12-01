import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type ITimingDifferenceParams = IToggleCheckParams;

export const timingDifferenceDefinition = defineToggleCheck({
   id: 'timingDifference',
   version: 1,
   category: 'other',
   title: 'Timing Difference',
   description: 'Check for timing difference between current and above difficulty.',
   defaults: { enabled: false },
});
