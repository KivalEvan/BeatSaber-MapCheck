import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IProgressionParams extends IJsonObject {
   readonly enabled: boolean;
   readonly ExpertPlus: boolean;
   readonly Expert: boolean;
   readonly Hard: boolean;
   readonly Normal: boolean;
   readonly Easy: boolean;
}

export const progressionDefinition: ICheckDefinition<IProgressionParams> = {
   id: 'progression',
   version: 1,
   category: 'general',
   title: 'Difficulty Progression',
   description: 'Evaluate difficulty progression against rankability criteria.',
   order: {
      input: CheckInputOrder.GENERAL_PROGRESSION,
      output: CheckOutputOrder.GENERAL_PROGRESSION,
   },
   defaults: {
      enabled: false,
      ExpertPlus: true,
      Expert: true,
      Hard: true,
      Normal: true,
      Easy: true,
   },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Difficulty Progression',
         description: 'Evaluate difficulty progression against rankability criteria.',
         container: 'block',
      },
      {
         type: 'group',
         label: '',
         container: 'list',
         controls: [
            {
               type: 'toggle',
               key: 'ExpertPlus',
               label: 'Expert+',
               description: 'Toggle check progression for Standard Expert+',
            },
            {
               type: 'toggle',
               key: 'Expert',
               label: 'Expert',
               description: 'Toggle check progression for Standard Expert',
            },
            {
               type: 'toggle',
               key: 'Hard',
               label: 'Hard',
               description: 'Toggle check progression for Standard Hard',
            },
            {
               type: 'toggle',
               key: 'Normal',
               label: 'Normal',
               description: 'Toggle check progression for Standard Normal',
            },
            {
               type: 'toggle',
               key: 'Easy',
               label: 'Easy',
               description: 'Toggle check progression for Standard Easy',
            },
         ],
      },
   ],
};
