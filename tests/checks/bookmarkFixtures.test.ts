import { it } from 'vitest';
import { expectTestTrackLocations } from '../loader';

it.each([
   'acceptablePrec',
   'doubleDirectional',
   'hammerHit',
   'hitboxInline',
   'hitboxReverseStair',
   'hitboxStair',
   'improperWindow',
   'slowSlider',
   'speedPause',
   'varySwing',
   'centerObstacle',
   'rankableObstacle',
   'shortObstacle',
   'zeroObstacle',
])('%s', expectTestTrackLocations);
