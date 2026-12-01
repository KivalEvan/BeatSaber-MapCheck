import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IOutsidePlayableParams = IToggleCheckParams;

export const outsidePlayableDefinition = defineToggleCheck({
   id: 'outsidePlayable',
   category: 'other',
   title: 'Outside Playable Object',
   description: 'Look for objects starting before or ending after the song.',
});
