import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IVnjsParams = IToggleCheckParams;

export const vnjsDefinition = defineToggleCheck({
   id: 'vnjs',
   version: 1,
   category: 'other',
   title: 'Variable NJS',
   description: 'Look for appropriate variable NJS by change speed and relative NJS from base.',
   defaults: { enabled: true },
});
