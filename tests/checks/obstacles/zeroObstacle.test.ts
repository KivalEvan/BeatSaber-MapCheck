import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('zeroObstacle', () => {
   const [checkArgs, expectOutput] = getInput('zeroObstacle');
   const results = runCheck('zeroObstacle', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
