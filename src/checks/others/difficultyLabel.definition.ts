import { numberControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheckWithToggle } from '../../types/checks/order';

export interface IDifficultyLabelParams extends IJsonObject {
   readonly enabled: boolean;
   rules: DifficultyLabelRules;
   maxCharacters: number;
}

export enum DifficultyLabelRules {
   Characters = 'characters',
   BeatLeader = 'beatleader',
}

export const difficultyLabelDefinition = defineCheckWithToggle<IDifficultyLabelParams>({
   id: 'difficultyLabel',
   category: 'other',
   title: 'Difficulty Label Check',
   description: 'Check label character limits. Display and star order require manual review.',
   defaults: { enabled: true, rules: DifficultyLabelRules.Characters, maxCharacters: 30 },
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
