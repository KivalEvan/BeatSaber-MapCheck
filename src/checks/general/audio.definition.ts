import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IAudioParams = IToggleCheckParams;

export const audioDefinition = defineToggleCheck({
   id: 'audio',
   version: 1,
   category: 'general',
   title: 'Audio Duration',
   description: 'For ranking purpose, check for audio duration.',
   defaults: { enabled: true },
});
