import { tempoControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheckWithToggle } from '../../types/checks/order';

export interface ISpeedPauseParams extends IJsonObject {
   readonly enabled: boolean;
   maxTime: number;
}

export const speedPauseDefinition = defineCheckWithToggle<ISpeedPauseParams>({
   id: 'speedPause',
   version: 1,
   category: 'note',
   title: 'Speed Pause',
   description: 'Look for stream/burst containing timing gap causing sudden change of pace.',
   defaults: { enabled: false, maxTime: 0.075 },
   controls: [tempoControl('maxTime', 'stream speed (ms): ', ' (prec): ')],
});
