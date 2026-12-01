import { toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';

export interface IProgressionParams extends IJsonObject {
   readonly enabled: boolean;
   readonly ExpertPlus: boolean;
   readonly Expert: boolean;
   readonly Hard: boolean;
   readonly Normal: boolean;
   readonly Easy: boolean;
}

export const progressionDefinition = defineCheck<IProgressionParams>({
   id: 'progression',
   version: 1,
   category: 'general',
   title: 'Difficulty Progression',
   description: 'Evaluate difficulty progression against rankability criteria.',
   defaults: {
      enabled: false,
      ExpertPlus: true,
      Expert: true,
      Hard: true,
      Normal: true,
      Easy: true,
   },
   controls: [
      toggleControl('enabled', 'Difficulty Progression', {
         description: 'Evaluate difficulty progression against rankability criteria.',
         container: 'block',
      }),
      {
         type: 'group',
         label: '',
         container: 'list',
         controls: [
            toggleControl('ExpertPlus', 'Expert+', {
               description: 'Toggle check progression for Standard Expert+',
            }),
            toggleControl('Expert', 'Expert', {
               description: 'Toggle check progression for Standard Expert',
            }),
            toggleControl('Hard', 'Hard', {
               description: 'Toggle check progression for Standard Hard',
            }),
            toggleControl('Normal', 'Normal', {
               description: 'Toggle check progression for Standard Normal',
            }),
            toggleControl('Easy', 'Easy', {
               description: 'Toggle check progression for Standard Easy',
            }),
         ],
      },
   ],
});
