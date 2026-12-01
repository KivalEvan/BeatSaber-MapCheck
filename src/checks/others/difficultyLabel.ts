import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import {
   difficultyLabelDefinition,
   DifficultyLabelRules,
   type IDifficultyLabelParams,
} from './difficultyLabel.definition';
import { textCheckResult } from '../textCheckResult';

export const difficultyLabelExecutor: ICheckExecutor<IDifficultyLabelParams> = {
   id: difficultyLabelDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      if (context.target !== 'difficulty')
         throw new Error('Difficulty Label Check requires a difficulty beatmap.');
      if (params.rules === DifficultyLabelRules.BeatLeader) return [];
      const value = context.beatmap.info.customData._difficultyLabel;
      return value && value.length > params.maxCharacters
         ? [
              textCheckResult(difficultyLabelDefinition.id, 'too-long', 'rank', [
                 `Difficulty label is too long (${value.length} characters)`,
                 `Maximum: ${params.maxCharacters} characters.`,
              ]),
           ]
         : [];
   },
};
