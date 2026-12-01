import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import {
   difficultyLabelDefinition,
   type IDifficultyLabelParams,
} from './difficultyLabel.definition';

export const difficultyLabelExecutor: ICheckExecutor<IDifficultyLabelParams> = {
   id: difficultyLabelDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      if (context.target !== 'difficulty')
         throw new Error('Difficulty Label Check requires a difficulty beatmap.');
      const value = context.beatmap.info.customData._difficultyLabel;
      return value && value.length > 30
         ? [
              {
                 id: 'difficultyLabel.too-long',
                 checkId: difficultyLabelDefinition.id,
                 code: 'too-long',
                 severity: 'rank',
                 message: [
                    {
                       type: 'text',
                       text: `Difficulty label is too long (${value.length} characters)`,
                    },
                    { type: 'text', text: 'exceeded 30 max characters by ranking criteria' },
                 ],
              },
           ]
         : [];
   },
};
