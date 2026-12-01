import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IInvalidObjectParams = IToggleCheckParams;

export const invalidObjectDefinition = defineToggleCheck({
   id: 'invalidObject',
   version: 1,
   category: 'other',
   title: 'Invalid Object',
   description: 'Validate beatmap object to be compatible with vanilla (ignores for modded).',
   defaults: { enabled: true },
});
