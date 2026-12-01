import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type INjsParams = IToggleCheckParams;

export const njsDefinition = defineToggleCheck({
   id: 'njs',
   category: 'other',
   title: 'NJS Check',
   description: 'Check note jump speed for suitable value.',
});
