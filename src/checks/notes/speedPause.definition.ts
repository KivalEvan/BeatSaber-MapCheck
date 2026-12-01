import { tempoControl } from '../../types/checks/controls';
import { defineCheckWithToggle } from '../../types/checks/order';

export const speedPauseDefinition = defineCheckWithToggle({
   id: 'speedPause',
   category: 'note',
   title: 'Speed Pause',
   description: 'Look for stream/burst containing timing gap causing sudden change of pace.',
   defaults: { enabled: false, maxTime: 0.075 },
   controls: [tempoControl('maxTime', 'stream speed (ms): ', ' (prec): ')],
});

export type ISpeedPauseParams = typeof speedPauseDefinition.defaults;
