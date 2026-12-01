import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IAudioParams extends IJsonObject {
   readonly enabled: boolean;
}

export const audioDefinition: ICheckDefinition<IAudioParams> = {
   id: 'audio',
   version: 1,
   category: 'general',
   title: 'Audio Duration',
   description: 'For ranking purpose, check for audio duration.',
   order: { input: CheckInputOrder.GENERAL_AUDIO, output: CheckOutputOrder.GENERAL_AUDIO },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Audio Duration',
         description: 'For ranking purpose, check for audio duration.',
      },
   ],
};
