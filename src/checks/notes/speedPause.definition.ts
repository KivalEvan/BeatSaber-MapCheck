import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface ISpeedPauseParams extends IJsonObject {
   readonly enabled: boolean;
   maxTime: number;
}

export const speedPauseDefinition: ICheckDefinition<ISpeedPauseParams> = {
   id: 'speedPause',
   version: 1,
   category: 'note',
   title: 'Speed Pause',
   description: 'Look for stream/burst containing timing gap causing sudden change of pace.',
   order: { input: CheckInputOrder.NOTES_SPEED_PAUSE, output: CheckOutputOrder.NOTES_SPEED_PAUSE },
   defaults: { enabled: false, maxTime: 0.075 },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Speed Pause',
         description: 'Look for stream/burst containing timing gap causing sudden change of pace.',
      },
      {
         type: 'tempo',
         key: 'maxTime',
         label: 'stream speed (ms): ',
         beatLabel: ' (prec): ',
         storedUnit: 'seconds',
         min: 0,
         beatMin: 0,
      },
   ],
};
