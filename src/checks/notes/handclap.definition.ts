import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IHandclapParams = IToggleCheckParams;

export const handclapDefinition = defineToggleCheck({
   id: 'handclap',
   version: 1,
   category: 'note',
   title: 'Handclap',
   description:
      'Note pattern that may induce controller clashing during swing, does not capture implicit handclap such as crossover.',
   defaults: { enabled: true },
});
