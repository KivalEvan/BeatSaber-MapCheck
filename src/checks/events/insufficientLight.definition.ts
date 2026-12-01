import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IInsufficientLightParams = IToggleCheckParams;

export const insufficientLightDefinition = defineToggleCheck({
   id: 'insufficientLight',
   version: 1,
   category: 'event',
   title: 'Insufficient Lighting Event',
   description: 'Check if there is enough light event.',
   defaults: { enabled: true },
});
