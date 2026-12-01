import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type INjsParams = IToggleCheckParams;

export const njsDefinition = defineToggleCheck({
   id: 'njs',
   version: 1,
   category: 'other',
   title: 'NJS Check',
   description: 'Check note jump speed for suitable value.',
   defaults: { enabled: true },
});
