import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IInvalidEventBoxParams = IToggleCheckParams;

export const invalidEventBoxDefinition = defineToggleCheck({
   id: 'invalidEventBox',
   version: 1,
   category: 'event',
   title: 'Invalid Event Box',
   description: 'Check for valid event box group usage.',
   defaults: { enabled: true },
});
