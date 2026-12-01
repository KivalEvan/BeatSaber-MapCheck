import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IOutsidePlayableParams = IToggleCheckParams;

export const outsidePlayableDefinition = defineToggleCheck({
   id: 'outsidePlayable',
   version: 1,
   category: 'other',
   title: 'Outside Playable Object',
   description: 'Look for any object starting before and after song timer.',
   defaults: { enabled: true },
});
