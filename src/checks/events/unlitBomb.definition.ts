import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IUnlitBombParams extends IJsonObject {
   readonly enabled: boolean;
}

export const unlitBombDefinition: ICheckDefinition<IUnlitBombParams> = {
   id: 'unlitBomb',
   version: 1,
   category: 'event',
   title: 'Unlit Bomb',
   description: 'Check for lighting around bomb.',
   order: {
      input: CheckInputOrder.EVENTS_UNLIT_BOMB,
      output: CheckOutputOrder.EVENTS_UNLIT_BOMB,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Unlit Bomb',
         description: 'Check for lighting around bomb.',
      },
   ],
};
