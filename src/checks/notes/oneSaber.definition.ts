import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IOneSaberParams = IToggleCheckParams;

export const oneSaberDefinition = defineToggleCheck({
   id: 'oneSaber',
   version: 1,
   category: 'note',
   title: 'One Saber',
   description: 'Check for one saber.',
   defaults: { enabled: true },
});
