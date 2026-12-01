import { numberControl } from '../../types/checks/controls';
import { defineCheckWithToggle } from '../../types/checks/order';

export enum DifficultyLabelRules {
   Characters = 'characters',
   BeatLeader = 'beatleader',
}

export const difficultyLabelDefinition = defineCheckWithToggle({
   id: 'difficultyLabel',
   category: 'other',
   title: 'Difficulty Label Check',
   description: 'Check label character limits. Display and star order require manual review.',
   defaults: {
      enabled: true,
      rules: DifficultyLabelRules.Characters as DifficultyLabelRules,
      maxCharacters: 30,
   },
   controls: [
      {
         type: 'select',
         key: 'rules',
         label: 'Label rules',
         options: [
            { label: 'Character limit', value: DifficultyLabelRules.Characters },
            { label: 'Manual review only', value: DifficultyLabelRules.BeatLeader },
         ],
      },
      numberControl('maxCharacters', 'Maximum characters', {
         min: 0,
         step: 1,
         integer: true,
         absolute: true,
         decimals: 0,
      }),
   ],
});

export type IDifficultyLabelParams = typeof difficultyLabelDefinition.defaults;
