import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IInvalidEventBoxParams = IToggleCheckParams;

export const invalidEventBoxDefinition = defineToggleCheck({
   id: 'invalidEventBox',
   category: 'event',
   title: 'Invalid Event Box',
   description: 'Check for valid event box group usage.',
});
