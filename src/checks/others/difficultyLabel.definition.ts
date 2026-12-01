import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IDifficultyLabelParams = IToggleCheckParams;

export const difficultyLabelDefinition = defineToggleCheck({
   id: 'difficultyLabel',
   version: 1,
   category: 'other',
   title: 'Difficulty Label Check',
   description: 'For ranking purpose, check difficulty label to fit rankability criteria.',
   defaults: { enabled: true },
});
