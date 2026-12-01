import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IDifficultyLabelParams extends IJsonObject {
   readonly enabled: boolean;
}

export const difficultyLabelDefinition: ICheckDefinition<IDifficultyLabelParams> = {
   id: 'difficultyLabel',
   version: 1,
   category: 'other',
   title: 'Difficulty Label Check',
   description: 'For ranking purpose, check difficulty label to fit rankability criteria.',
   order: {
      input: CheckInputOrder.OTHERS_DIFFICULTY_LABEL,
      output: CheckOutputOrder.OTHERS_DIFFICULTY_LABEL,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Difficulty Label Check',
         description: 'For ranking purpose, check difficulty label to fit rankability criteria.',
      },
   ],
};
