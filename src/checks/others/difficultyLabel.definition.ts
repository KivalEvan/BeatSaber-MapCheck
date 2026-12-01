import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IDifficultyLabelParams = IToggleCheckParams;

export const difficultyLabelDefinition = defineToggleCheck({
   id: 'difficultyLabel',
   category: 'other',
   title: 'Difficulty Label Check',
   description: 'For ranking purpose, check difficulty label to fit rankability criteria.',
});
