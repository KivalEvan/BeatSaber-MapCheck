import { defineToggleCheck } from '../../types/checks/order';

export const handclapDefinition = defineToggleCheck({
   id: 'handclap',
   category: 'note',
   title: 'Handclap',
   description:
      'Note pattern that may induce controller clashing during swing, does not capture implicit handclap such as crossover.',
});
