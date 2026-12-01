import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IHandclapParams extends IJsonObject {
   readonly enabled: boolean;
}

export const handclapDefinition: ICheckDefinition<IHandclapParams> = {
   id: 'handclap',
   version: 1,
   category: 'note',
   title: 'Handclap',
   description:
      'Note pattern that may induce controller clashing during swing, does not capture implicit handclap such as crossover.',
   order: { input: CheckInputOrder.NOTES_HANDCLAP, output: CheckOutputOrder.NOTES_HANDCLAP },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Handclap',
         description:
            'Note pattern that may induce controller clashing during swing, does not capture implicit handclap such as crossover.',
      },
   ],
};
