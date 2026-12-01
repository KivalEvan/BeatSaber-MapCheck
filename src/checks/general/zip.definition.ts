import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IZipParams extends IJsonObject {
   readonly enabled: boolean;
}

export const zipDefinition: ICheckDefinition<IZipParams> = {
   id: 'zip',
   version: 1,
   category: 'general',
   title: 'Beatmap ZIP',
   description: 'Entrypoint not in root directory.',
   order: { input: CheckInputOrder.GENERAL_ZIP, output: CheckOutputOrder.GENERAL_ZIP },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Beatmap ZIP',
         description: 'Entrypoint not in root directory.',
      },
   ],
};
