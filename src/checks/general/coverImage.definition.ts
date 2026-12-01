import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type ICoverImageParams = IToggleCheckParams;

export const coverImageDefinition = defineToggleCheck({
   id: 'coverImage',
   category: 'general',
   title: 'Validate Cover Image',
   description: 'Validate cover image.',
});
