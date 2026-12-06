import { it } from 'vitest';
import { expectTestTrackLocations, getInput, runCheck } from '../loader';
import { getAndCompareStringLabel } from '../utils';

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

it('excessiveDouble', () => {
   const [checkArgs] = getInput('excessiveDouble');
   const results = runCheck('excessiveDouble', checkArgs);
   getAndCompareStringLabel(0, results, '80%');
});
