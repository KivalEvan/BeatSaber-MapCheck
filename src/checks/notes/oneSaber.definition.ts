import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IOneSaberParams extends IJsonObject {
   readonly enabled: boolean;
}

export const oneSaberDefinition: ICheckDefinition<IOneSaberParams> = {
   id: 'oneSaber',
   version: 1,
   category: 'note',
   title: 'One Saber',
   description: 'Check for one saber.',
   order: { input: CheckInputOrder.NOTES_ONE_SABER, output: CheckOutputOrder.NOTES_ONE_SABER },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'One Saber',
         description: 'Check for one saber.',
      },
   ],
};
