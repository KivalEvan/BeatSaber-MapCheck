import { numberControl, toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';
import { controlList } from '../groupedControls';

export interface IProgressionParams extends IJsonObject {
   readonly enabled: boolean;
   readonly songDuration: number;
   readonly ExpertPlus: boolean;
   readonly Expert: boolean;
   readonly Hard: boolean;
   readonly Normal: boolean;
   readonly Easy: boolean;
}

export const progressionDefinition = defineCheck<IProgressionParams>({
   id: 'progression',
   version: 2,
   category: 'general',
   title: 'Difficulty Progression',
   description:
      'Check the numerical ScoreSaber difficulty spread requirements. Musical difficulty and the effective-BPM exception need manual review.',
   defaults: {
      enabled: false,
      songDuration: 0,
      ExpertPlus: true,
      Expert: true,
      Hard: true,
      Normal: true,
      Easy: true,
   },
   controls: [
      toggleControl('enabled', 'Difficulty Progression', {
         description: 'Check the numerical ScoreSaber difficulty spread requirements.',
         container: 'block',
      }),
      controlList(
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
      ),
      numberControl('songDuration', 'Song length (s; 0 = audio)', {
         description:
            'Use the official song length, or the span from the first to last significant musical element when no official length is available.',
         min: 0,
         decimals: 2,
      }),
   ],
});
